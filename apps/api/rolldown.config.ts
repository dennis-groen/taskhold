import { decode, encode, type SourceMapSegment } from "@jridgewell/sourcemap-codec";
import { sentryRollupPlugin } from "@sentry/node/rollup";
import { defineConfig, type Plugin, type RolldownOptions } from "rolldown";

// https://github.com/getsentry/sentry-javascript/pull/25359
const requireSentryEsm: Plugin = {
  name: "require-sentry-esm",
  resolveId(source, importer, extra) {
    if (extra.kind !== "require-call" || !/^(@sentry\/|@opentelemetry\/api$)/.test(source)) {
      return null;
    }
    return this.resolve(source, importer, { kind: "import-statement", skipSelf: true });
  },
};

// https://github.com/colinhacks/zod/issues/6050
const zodWithoutLocales: Plugin = {
  name: "zod-without-locales",
  transform: {
    filter: { id: /[\\/]zod[\\/]v4[\\/](classic[\\/]external|core[\\/]index)\.js$/ },
    handler(code) {
      const reexport = 'export * as locales from "../locales/index.js";';
      if (!code.includes(reexport))
        throw new Error("zod no longer re-exports its locales this way");
      return { code: code.replace(reexport, "export const locales = {};"), map: null };
    },
  },
};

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
      codeSplitting: false,
      minify: true,
      sourcemap: true,
      sourcemapExcludeSources: true,
    },
  };
}

type SentryPlugin = ReturnType<typeof sentryRollupPlugin>[number];

function asRolldownPlugin(plugin: SentryPlugin): Plugin;
function asRolldownPlugin(plugin: unknown): unknown {
  return plugin;
}

export default defineConfig([
  bundle("src/index.ts", "dist/index.js", [
    requireSentryEsm,
    ...sentryRollupPlugin({ disable: true, telemetry: false }).map((plugin) =>
      asRolldownPlugin(plugin),
    ),
  ]),
  bundle("src/db/migrate.ts", "dist/db/migrate.js", []),
]);
