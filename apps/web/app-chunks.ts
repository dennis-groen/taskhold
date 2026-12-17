// How the build splits the web app into chunks, so the first load fetches only what the first
// paint needs (test/bundle-size.test.ts holds the budgets).
//
// main.tsx, the entry, is little more than React DOM: it loads the app (src/App.tsx) with a dynamic
// import once Temporal is there, because many of the app's modules make Temporal values as they
// load. So:
// - Everything App.tsx imports statically is kept in one chunk, as it was in the entry before.
//   Rolldown would otherwise cut it into dozens of small shared chunks.
// - Packages that change rarely get chunks of their own, which stay cached across new versions.
//   They come before the app's group: the entry imports React, and a chunk the entry imports must
//   hold nothing that runs Temporal as it loads.
// - Sentry and its Replay are chunks of their own, loaded after the first paint (src/instrument.ts)
//   and left out of the precache (offline-files.ts).
// - appPreload adds the app's chunk, the chunks it imports and its stylesheet to index.html, so the
//   browser fetches them alongside the entry instead of after it runs, and the page is styled from
//   the first paint (dark mode never flashes white). Vite's own loader finds the stylesheet already
//   there and doesn't add it twice.
import type { HtmlTagDescriptor, Plugin, Rolldown } from "vite";

const VENDOR_CHUNKS: Rolldown.CodeSplittingGroup[] = [
  // Vite's dynamic import helper: the entry needs it, and the app's group would take it otherwise
  { name: "preload-helper", test: /^\0vite[\\/]preload-helper/, priority: 60 },
  { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 50 },
  { name: "tanstack", test: /node_modules[\\/]@tanstack[\\/]/, priority: 50 },
  { name: "cn", test: /node_modules[\\/]cn[\\/]/, priority: 50 },
  { name: "temporal-polyfill", test: /node_modules[\\/]temporal-polyfill[\\/]/, priority: 50 },
  // After React, which @sentry/react imports; before Replay, so it doesn't take the code both share
  {
    name: "sentry",
    test: /node_modules[\\/](@sentry[\\/](?!replay)[^\\/]+|web-vitals|hoist-non-react-statics)[\\/]/,
    priority: 40,
  },
  { name: "sentry-replay", test: /node_modules[\\/]@sentry[\\/]replay/, priority: 30 },
];

type Chunk = Rolldown.OutputChunk;

export function appChunks(appModule: string): {
  plugins: Plugin[];
  codeSplitting: Rolldown.CodeSplittingOptions;
} {
  // Every module App.tsx imports statically, but none the entry imports too: that would make the
  // entry import the app's chunk, and run it before Temporal
  const appGraph = new Set<string>();

  const collectAppGraph: Plugin = {
    name: "taskhold:app-graph",
    apply: "build",
    buildEnd() {
      const graph = (from: string) => {
        const found = new Set<string>();
        const visit = (id: string) => {
          if (found.has(id)) return;
          found.add(id);
          this.getModuleInfo(id)?.importedIds.forEach(visit);
        };
        visit(from);
        return found;
      };
      const entries = [...this.getModuleIds()].filter((id) => this.getModuleInfo(id)?.isEntry);
      const entryGraph = new Set(entries.flatMap((entry) => [...graph(entry)]));
      for (const id of graph(appModule)) if (!entryGraph.has(id)) appGraph.add(id);
    },
  };

  return {
    plugins: [collectAppGraph, appPreload(appModule)],
    codeSplitting: {
      groups: [
        ...VENDOR_CHUNKS,
        {
          name: "App",
          // Not the icons: icons.ts re-exports every one, so they would all come along. Rolldown
          // puts each with the pages that use it. For the same reason the group takes only the
          // modules above, not everything they import.
          test: (id) => appGraph.has(id) && !/node_modules[\\/]@phosphor-icons[\\/]/.test(id),
          includeDependenciesRecursively: false,
          priority: 10,
        },
      ],
    },
  };
}

function link(rel: string, href: string): HtmlTagDescriptor {
  return { tag: "link", attrs: { rel, crossorigin: true, href: `/${href}` }, injectTo: "head" };
}

function appPreload(appModule: string): Plugin {
  return {
    name: "taskhold:app-preload",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        if (!bundle) return [];
        const chunks = Object.values(bundle).filter((file): file is Chunk => file.type === "chunk");
        const app = chunks.find((chunk) => chunk.facadeModuleId === appModule);
        if (!app) throw new Error(`app-preload: no chunk for ${appModule}`);
        const entry = chunks.find((chunk) => chunk.isEntry);

        // The app's chunk and every chunk it imports statically, except what the entry preloads
        const already = new Set([entry?.fileName, ...(entry?.imports ?? [])]);
        const needed = new Set<string>();
        const visit = (fileName: string) => {
          if (needed.has(fileName) || already.has(fileName)) return;
          needed.add(fileName);
          const chunk = bundle[fileName];
          if (chunk?.type === "chunk") chunk.imports.forEach(visit);
        };
        visit(app.fileName);

        const styles = [...needed].flatMap((fileName) => {
          const chunk = bundle[fileName];
          return chunk?.type === "chunk" ? [...(chunk.viteMetadata?.importedCss ?? [])] : [];
        });
        return [
          ...styles.map((href) => link("stylesheet", href)),
          ...[...needed].map((href) => link("modulepreload", href)),
        ];
      },
    },
  };
}
