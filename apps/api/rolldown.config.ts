// `pnpm build`: the API as two self-contained ESM files, so the Docker image needs no node_modules
// (docs/operations.md). dist/index.js is the server, dist/db/migrate.js the migrations the image
// runs before it. Every package is bundled; pino-pretty is left out, as only development uses it.
import { decode, encode, type SourceMapSegment } from "@jridgewell/sourcemap-codec";
import { sentryRollupPlugin } from "@sentry/node/rollup";
import { defineConfig, type Plugin, type RolldownOptions } from "rolldown";

// Sentry's build-time instrumentation adds `require("@sentry/server-utils")` to the CommonJS
// packages it instruments (pg). Resolved as a require, that's Sentry's CommonJS build: a second
// copy of Sentry next to the ESM one the app imports. Both import the same one instead.
const requireSentryEsm: Plugin = {
  name: "require-sentry-esm",
  resolveId(source, importer, extra) {
    if (extra.kind !== "require-call" || !/^(@sentry\/|@opentelemetry\/api$)/.test(source)) {
      return null;
    }
    return this.resolve(source, importer, { kind: "import-statement", skipSelf: true });
  },
};

// drizzle-orm/zod uses zod's `z` as a value, which keeps every export of it, and with them all 64 of
// zod's message translations (a third of zod). The app only uses English, zod's default.
const zodWithoutLocales: Plugin = {
  name: "zod-without-locales",
  transform: {
    filter: { id: /[\\/]zod[\\/]v4[\\/](classic[\\/]external|core[\\/]index)\.js$/ },
    handler(code) {
      const reexport = 'export * as locales from "../locales/index.js";';
      if (!code.includes(reexport))
        throw new Error("zod no longer re-exports its locales this way");
      // Same lines and columns before the change, so the source map can stay as it is
      return { code: code.replace(reexport, "export const locales = {};"), map: null };
    },
  },
};

// With --enable-source-maps, Node parses the source map at startup (pino asks for its caller's file
// as it's created). The whole bundle's map takes about 80 ms to parse; the app's own code's, about
// 20. So the map covers src/ only: stack frames in the app point to src/*.ts, frames inside a
// package point to the bundle.
const appOnlySourceMap: Plugin = {
  name: "app-only-source-map",
  generateBundle(_options, output) {
    for (const file of Object.values(output)) {
      if (file.type !== "asset" || !file.fileName.endsWith(".map")) continue;
      file.source = JSON.stringify(withAppMappingsOnly(JSON.parse(String(file.source))));
    }
  },
};

type SourceMap = { sources: string[]; names: string[]; mappings: string };

function withAppMappingsOnly<Map extends SourceMap>(map: Map): Map {
  const sources = keptEntries(map.sources);
  const names = keptEntries(map.names);
  const mappings = decode(map.mappings).map((line) => {
    const kept: SourceMapSegment[] = [];
    for (const segment of line) {
      if (segment.length === 1 || (map.sources[segment[1]] ?? "").includes("node_modules")) {
        // A package's code stays in the map as unmapped, or it would read as the app line before it
        if (kept.at(-1)?.length !== 1) kept.push([segment[0]]);
        continue;
      }
      const [column, source, sourceLine, sourceColumn] = segment;
      kept.push(
        segment.length === 4
          ? [column, sources.keep(source), sourceLine, sourceColumn]
          : [column, sources.keep(source), sourceLine, sourceColumn, names.keep(segment[4])],
      );
    }
    return kept;
  });
  return { ...map, sources: sources.kept, names: names.kept, mappings: encode(mappings) };
}

/** The entries of a list that are still used, renumbered in the order they're kept */
function keptEntries(all: string[]) {
  const kept: string[] = [];
  const newIndex = new Map<number, number>();
  const keep = (index: number) => {
    let to = newIndex.get(index);
    if (to === undefined) {
      to = kept.push(all[index] ?? "") - 1;
      newIndex.set(index, to);
    }
    return to;
  };
  return { kept, keep };
}

function bundle(input: string, file: string, plugins: Plugin[]): RolldownOptions {
  return {
    input,
    platform: "node",
    external: ["pino-pretty"],
    plugins: [zodWithoutLocales, ...plugins, appOnlySourceMap],
    output: {
      file,
      format: "esm",
      // One file: dynamic imports are inlined rather than split into chunks
      codeSplitting: false,
      minify: true,
      sourcemap: true,
      // Stack traces need the mappings, not the source text
      sourcemapExcludeSources: true,
    },
  };
}

export default defineConfig([
  bundle("src/index.ts", "dist/index.js", [
    requireSentryEsm,
    // Instruments Hono, Pino and pg at build time, as Sentry's runtime hook does in development.
    // `disable` turns off only its release and source map upload part: Node applies the source
    // maps (--enable-source-maps). Rolldown runs Rollup plugins; only their types differ.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a Rollup plugin, run by rolldown
    ...(sentryRollupPlugin({ disable: true, telemetry: false }) as unknown as Plugin[]),
  ]),
  // Runs before the server starts, without Sentry
  bundle("src/db/migrate.ts", "dist/db/migrate.js", []),
]);
