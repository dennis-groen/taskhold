// Phosphor draws every icon in six weights, and each icon's module carries all six. The build keeps
// only the weights the app draws each icon in, which is most of the icons' bytes, in the first load
// and in what the service worker keeps. It reads them from the source (iconUses):
// - an icon written as an element (<CheckIcon weight="bold" />) is drawn in that weight, or regular
// - an icon passed on, as a prop or in a table, can be drawn regular or bold by whatever draws it
// - filled and duotone are the exceptions: only the DRAWS_PASSED files draw a passed icon in those,
//   and only icons passed from PASSED_FROM, or in a file with an <EmptyState>, keep them. The build
//   fails when another component starts to.
// Should an icon still be asked for in a weight that isn't there, it draws one that is, not nothing.
// test/smaller-build.test.ts tests the reading.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { parseSync, type Plugin } from "vite";

const WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone"] as const;
export type Weight = (typeof WEIGHTS)[number];

/** What any component can draw an icon in that was passed to it */
const PASSED_WEIGHTS: Weight[] = ["regular", "bold"];
/** The files that draw a passed icon in another weight */
const DRAWS_PASSED: Record<string, Weight> = {
  "components/layout/Dock.tsx": "fill",
  "components/layout/HouseholdShell.tsx": "fill",
  "components/layout/EmptyState.tsx": "duotone",
  "components/RootError.tsx": "duotone",
  "features/house-info/components/EntrySheet.tsx": "duotone",
  "features/house-info/components/HouseInfoPage.tsx": "duotone",
  "features/shopping/components/PhotoViewer.tsx": "duotone",
};
/** Where the icons they draw come from, besides each file with an <EmptyState> */
const PASSED_FROM: Record<string, Weight> = {
  "components/layout/nav-items.ts": "fill",
  "components/RootError.tsx": "duotone",
  "features/house-info/entry-kinds.ts": "duotone",
  "features/shopping/components/PhotoViewer.tsx": "duotone",
};

/** Where icons are imported from: icons.ts, or Phosphor itself in the generated components/ui */
const ICON_MODULES = ["@/components/icons.ts", "@phosphor-icons/react"];

type Node = Record<string, unknown> & { type: string };

function isNode(value: unknown): value is Node {
  return (
    typeof value === "object" && value !== null && "type" in value && typeof value.type === "string"
  );
}

function children(node: Node): Node[] {
  return Object.values(node).flatMap((value) =>
    Array.isArray(value) ? value.filter(isNode) : isNode(value) ? [value] : [],
  );
}

/** The weights an expression can come to: one written out, or a choice between those */
function weightsIn(node: unknown): Weight[] | null {
  if (!isNode(node)) return null;
  if (node.type === "JSXExpressionContainer") return weightsIn(node.expression);
  if (node.type === "ConditionalExpression") {
    const [one, other] = [weightsIn(node.consequent), weightsIn(node.alternate)];
    return one && other && [...one, ...other];
  }
  const weight = WEIGHTS.find((name) => name === node.value);
  return weight ? [weight] : null;
}

/** The weights an element's `weight` asks for; null when that can't be read from the source */
function drawnIn(element: Node): Weight[] | null {
  const attributes = Array.isArray(element.attributes) ? element.attributes.filter(isNode) : [];
  if (attributes.some((attribute) => attribute.type === "JSXSpreadAttribute")) return null;
  const weight = attributes.find(
    (attribute) => isNode(attribute.name) && attribute.name.name === "weight",
  );
  return weight ? weightsIn(weight.value) : ["regular"];
}

/** The icons a file imports: the name it uses for each, and Phosphor's */
function importedIcons(program: Node): Map<unknown, string> {
  const icons = new Map<unknown, string>();
  for (const statement of children(program)) {
    if (statement.type !== "ImportDeclaration" || !isNode(statement.source)) continue;
    if (
      !ICON_MODULES.some((module) => isNode(statement.source) && statement.source.value === module)
    )
      continue;
    for (const { local, imported } of children(statement)) {
      if (!isNode(local) || !isNode(imported) || typeof imported.name !== "string") continue;
      if (imported.name.endsWith("Icon")) icons.set(local.name, imported.name.slice(0, -4));
    }
  }
  return icons;
}

/** Phosphor's component draws nothing for a weight that isn't there: have it draw one that is */
const DRAWN = "m.get(o != null ? o : f)";
const ICON_BASE = /@phosphor-icons[\\/]react[\\/]dist[\\/]lib[\\/]IconBase\.es\.js$/;

/** Which weights a file draws each of its icons in, by Phosphor's name for the icon */
export function iconUses(file: string, code: string): Map<string, Set<Weight>> {
  const { program, errors } = parseSync(file, code);
  if (errors.length > 0 || !isNode(program)) throw new Error(`icon-weights: can't parse ${file}`);
  const icons = importedIcons(program);
  const uses = new Map<string, Set<Weight>>();
  const draw = (icon: string, weights: readonly Weight[]) =>
    uses.set(icon, new Set([...(uses.get(icon) ?? []), ...weights]));

  const passedWeights = [...PASSED_WEIGHTS];
  if (PASSED_FROM[file]) passedWeights.push(PASSED_FROM[file]);
  if (code.includes("<EmptyState")) passedWeights.push("duotone");

  const visit = (node: Node) => {
    if (node.type === "ImportDeclaration" || node.type === "JSXClosingElement") return;
    if (node.type === "JSXOpeningElement" && isNode(node.name)) {
      const icon = icons.get(node.name.name);
      const weights = drawnIn(node);
      if (icon) draw(icon, weights ?? WEIGHTS);
      const other = weights?.find((weight) => !PASSED_WEIGHTS.includes(weight));
      if (!icon && other && DRAWS_PASSED[file] !== other) {
        throw new Error(
          `icon-weights: ${file} draws an icon it was passed in ${other}, which the build may have dropped. Draw it in ${PASSED_WEIGHTS.join(" or ")}, or add the file to DRAWS_PASSED and where its icons come from to PASSED_FROM.`,
        );
      }
      children(node)
        .filter((child) => child !== node.name)
        .forEach(visit);
      return;
    }
    const passed = node.type === "Identifier" ? icons.get(node.name) : undefined;
    if (passed) draw(passed, passedWeights);
    children(node).forEach(visit);
  };
  visit(program);
  return uses;
}

/** Every file's uses together */
function usesUnder(src: string): Map<string, Set<Weight>> {
  const all = new Map<string, Set<Weight>>();
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const name = file.replaceAll(path.sep, "/");
    for (const [icon, weights] of iconUses(name, readFileSync(path.join(src, file), "utf8"))) {
      all.set(icon, new Set([...(all.get(icon) ?? []), ...weights]));
    }
  }
  return all;
}

// One weight's entry in an icon's Map of weights, in Phosphor's published modules:
//   [
//     "thin",
//     /* @__PURE__ */ a.createElement(...)
//   ],
const WEIGHT_ENTRY = /\n {2}\[\n {4}"(\w+)",\n[\s\S]*?\n {2}\],?/g;

export function iconWeights(src: string): Plugin {
  let uses = new Map<string, Set<Weight>>();
  return {
    name: "taskhold:icon-weights",
    apply: "build",
    buildStart() {
      uses = usesUnder(src);
    },
    transform: {
      filter: {
        id: [/@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/][^\\/]+\.es\.js$/, ICON_BASE],
      },
      handler(code, id) {
        if (ICON_BASE.test(id)) {
          if (!code.includes(DRAWN)) {
            throw new Error(`icon-weights: no "${DRAWN}" in ${id}. Update DRAWN for this version.`);
          }
          return { code: code.replace(DRAWN, `(${DRAWN} ?? m.values().next().value)`), map: null };
        }
        const weights = uses.get(path.basename(id, ".es.js"));
        // Bundled without the source using it by name: leave it whole
        if (!weights) return null;
        const found = [...code.matchAll(WEIGHT_ENTRY)].map(([, weight]) => weight);
        // A new version of Phosphor laid out differently would otherwise keep every weight unnoticed
        if (found.length !== WEIGHTS.length || !WEIGHTS.every((weight) => found.includes(weight))) {
          throw new Error(
            `icon-weights: expected ${WEIGHTS.join(", ")} in ${id}, found ${found.join(", ")}. Update WEIGHT_ENTRY for this version of @phosphor-icons/react.`,
          );
        }
        const kept = code.replace(WEIGHT_ENTRY, (entry, weight: string) =>
          [...weights].some((used) => used === weight) ? entry : "",
        );
        // Icon path data isn't worth mapping back to: no source map for these modules
        return { code: kept, map: { mappings: "" } };
      },
    },
  };
}
