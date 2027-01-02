import { readFileSync } from "node:fs";
import path from "node:path";

const EFFECTS = new Set(["useEffect", "useLayoutEffect", "useInsertionEffect"]);

const INSTEAD =
  "Work the value out while rendering, act in the event handler (flushSync first if it needs the new DOM), follow an outside source with useSyncExternalStore, or measure an element in a ref callback that returns its cleanup. See CODING_STANDARDS.md, No effects.";

const allowlists = new Map();

function allowedIn(allowlist, file) {
  if (!allowlists.has(allowlist)) {
    const entries = JSON.parse(readFileSync(allowlist, "utf8"));
    allowlists.set(allowlist, new Map(entries.map((entry) => [entry.file, entry.effects])));
  }
  return allowlists.get(allowlist).get(file) ?? 0;
}

function nameOf(node) {
  return node.type === "Literal" ? node.value : node.name;
}

function memberName(node) {
  if (node.type !== "MemberExpression") return undefined;
  if (!node.computed) return node.property.name;
  return node.property.type === "Literal" ? node.property.value : undefined;
}

function isDestructuredKey(node) {
  return node.parent.type === "ObjectPattern" && !node.computed && EFFECTS.has(nameOf(node.key));
}

export const noEffects = {
  meta: {
    type: "problem",
    docs: { description: "Ban React effects, with a shrink-only allowlist of the ones left." },
    schema: [
      {
        type: "object",
        properties: { allowlist: { type: "string" } },
        required: ["allowlist"],
        additionalProperties: false,
      },
    ],
    messages: {
      effect: `No new effects: this file has {{count}} (allowed {{allowed}}). ${INSTEAD}`,
      disguised: `Don't rename, re-export or pass around React's effect hooks. ${INSTEAD}`,
      tighten:
        "File now has {{count}} effects, below the {{allowed}} in lint/effects-allowlist.json. Lower its effects (or remove the entry at 0).",
    },
  },
  create(context) {
    const file = path.relative(context.cwd, context.filename).split(path.sep).join("/");
    const allowed = allowedIn(path.resolve(context.cwd, context.options[0].allowlist), file);
    const effects = [];
    const disguised = (node) => context.report({ node, messageId: "disguised" });

    return {
      ImportSpecifier(node) {
        if (node.parent.source.value !== "react") return;
        const imported = nameOf(node.imported);
        if (EFFECTS.has(imported) && node.local.name !== imported) disguised(node);
      },
      ExportSpecifier(node) {
        if (EFFECTS.has(nameOf(node.local))) disguised(node);
      },
      Property(node) {
        if (isDestructuredKey(node)) disguised(node);
      },
      VariableDeclarator(node) {
        const name =
          node.init?.type === "Identifier" ? node.init.name : memberName(node.init ?? {});
        if (EFFECTS.has(name)) disguised(node);
      },
      CallExpression(node) {
        const name = node.callee.type === "Identifier" ? node.callee.name : memberName(node.callee);
        if (EFFECTS.has(name)) effects.push(node);
      },
      "Program:exit"(program) {
        const data = { count: String(effects.length), allowed: String(allowed) };
        if (effects.length > allowed) {
          context.report({ node: effects[allowed], messageId: "effect", data });
        } else if (effects.length < allowed) {
          context.report({ node: program, messageId: "tighten", data });
        }
      },
    };
  },
};
