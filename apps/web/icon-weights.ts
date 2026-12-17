// Phosphor draws every icon in six weights, and each icon's module carries all six. The app uses
// four (regular, bold, fill, duotone), so the build drops the other two from every icon it bundles:
// about a third of the icons' bytes, in the first load and in what the service worker keeps.
// test/bundle-size.test.ts fails if the app asks for a dropped weight, which would draw nothing.
import type { Plugin } from "vite";

/** The weights no icon in the app is drawn in */
export const DROPPED_ICON_WEIGHTS = ["thin", "light"] as const;

// One weight's entry in an icon's Map of weights, in Phosphor's published modules:
//   [
//     "thin",
//     /* @__PURE__ */ a.createElement(...)
//   ],
const WEIGHT_ENTRY = new RegExp(
  String.raw`\n  \[\n    "(?:${DROPPED_ICON_WEIGHTS.join("|")})",\n[\s\S]*?\n  \],?`,
  "g",
);

export function iconWeights(): Plugin {
  return {
    name: "taskhold:icon-weights",
    apply: "build",
    transform: {
      filter: { id: /@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/][^\\/]+\.es\.js$/ },
      handler(code, id) {
        const dropped = code.match(WEIGHT_ENTRY)?.length ?? 0;
        // A new version of Phosphor laid out differently would otherwise keep every weight unnoticed
        if (dropped !== DROPPED_ICON_WEIGHTS.length) {
          throw new Error(
            `icon-weights: expected ${DROPPED_ICON_WEIGHTS.length} weights to drop in ${id}, found ${dropped}. Update WEIGHT_ENTRY for this version of @phosphor-icons/react.`,
          );
        }
        // Icon path data isn't worth mapping back to: no source map for these modules
        return { code: code.replace(WEIGHT_ENTRY, ""), map: { mappings: "" } };
      },
    },
  };
}
