// Tailwind writes every colour made with color-mix() twice: a plain fallback, then the real one
// inside @supports. Each browser the build is for (Vite's default target: Chrome and Edge 111,
// Firefox 114, Safari 16.4) has color-mix(), and Tailwind 4 needs Safari 16.4 and Chrome 111
// itself. So the build keeps only the real ones: about 20 KB less of a stylesheet every device keeps.
import type { Plugin } from "vite";

const SUPPORTS = /@supports \(color: ?color-mix\(in lab, red, red\)\)\s*\{/g;

/** A declaration, the last thing before the block it's the fallback of */
const LAST_DECLARATION = /(^|[{;}])(\s*)([\w-]+)\s*:[^{};]*;\s*$/;

/** What comes before a block, without its last declaration when the block sets that property too */
function withoutFallback(before: string, block: string): string {
  const [, , , property] = LAST_DECLARATION.exec(before) ?? [];
  if (!property || !block.trimStart().startsWith(`${property}:`)) return before;
  return before.replace(LAST_DECLARATION, "$1$2");
}

/** The same CSS with what's inside those blocks in place of its fallback */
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

/** Goes after Tailwind, which mustn't minify itself: its minifier merges the fallbacks first */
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
