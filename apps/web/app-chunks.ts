import type { HtmlTagDescriptor, Plugin, Rolldown } from "vite";

const VENDOR_CHUNKS: Rolldown.CodeSplittingGroup[] = [
  { name: "preload-helper", test: /^\0vite[\\/]preload-helper/, priority: 60 },
  { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 50 },
  { name: "tanstack", test: /node_modules[\\/]@tanstack[\\/]/, priority: 50 },
  { name: "cn", test: /node_modules[\\/]cn[\\/]/, priority: 50 },
  { name: "temporal-polyfill", test: /node_modules[\\/]temporal-polyfill[\\/]/, priority: 50 },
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
