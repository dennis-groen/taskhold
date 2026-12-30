import type { Plugin } from "vite";

const SUPPORTS = /@supports \(color: ?color-mix\(in lab, red, red\)\)\s*\{/g;

const LAST_DECLARATION = /(^|[{;}])(\s*)([\w-]+)\s*:[^{};]*;\s*$/;

function withoutFallback(before: string, block: string): string {
  const [, , , property] = LAST_DECLARATION.exec(before) ?? [];
  if (!property || !block.trimStart().startsWith(`${property}:`)) return before;
  return before.replace(LAST_DECLARATION, "$1$2");
}

export function withoutColorMixSupports(css: string): string {
  let out = "";
  let from = 0;
  for (const match of css.matchAll(SUPPORTS)) {
    const open = match.index + match[0].length;
    let depth = 1;
    let end = open;
    while (depth > 0 && end < css.length) {
      if (css[end] === "{") depth++;
      if (css[end] === "}") depth--;
      end++;
    }
    if (depth > 0) throw new Error("color-mix-fallbacks: an @supports block never closes");
    const block = css.slice(open, end - 1);
    out += withoutFallback(css.slice(from, match.index), block) + block;
    from = end;
  }
  return out + css.slice(from);
}

export function colorMixFallbacks(): Plugin {
  return {
    name: "taskhold:color-mix-fallbacks",
    apply: "build",
    enforce: "pre",
    transform: {
      filter: { id: /\.css$/ },
      handler(code) {
        return { code: withoutColorMixSupports(code), map: null };
      },
    },
  };
}
