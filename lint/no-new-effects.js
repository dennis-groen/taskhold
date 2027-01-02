import path from "node:path";

import { hookCallName, readAllowlist, toRepoPath } from "./frontend-state.js";

const EFFECTS = new Set(["useEffect", "useLayoutEffect", "useInsertionEffect"]);

export const noNewEffects = {
  meta: {
    type: "problem",
    docs: {
      description: "Ban new React effects, with a shrink-only allowlist for the ones that exist.",
    },
    schema: [
      {
        type: "object",
        properties: { allowlist: { type: "string" } },
        required: ["allowlist"],
        additionalProperties: false,
      },
    ],
    messages: {
      newEffect:
        "New effects are banned: this file has {{count}} and may have {{limit}}. Build it without one (CODING_STANDARDS.md, Effects, lists what to use instead). If you still think it needs one, stop and tell the user why. Only they can approve it: don't raise the cap in lint/effects-allowlist.json or suppress this rule without their yes.",
      tighten:
        "File now has {{count}} effects, below its cap of {{limit}} in lint/effects-allowlist.json. Lower maxEffects (or remove the entry at 0).",
    },
  },
  create(context) {
    const allowlist = readAllowlist(path.resolve(context.cwd, context.options[0].allowlist));
    const limit = allowlist.get(toRepoPath(context.cwd, context.filename))?.maxEffects ?? 0;
    const importedNames = new Map();
    const calls = [];

    return {
      ImportDeclaration(node) {
        if (node.source.value !== "react") return;
        for (const each of node.specifiers) {
          if (each.type === "ImportSpecifier") {
            importedNames.set(each.local.name, each.imported.name);
          }
        }
      },
      CallExpression(node) {
        const name = hookCallName(node);
        if (name) calls.push({ node, name });
      },
      "Program:exit"(programNode) {
        const effects = calls.filter(({ name }) => EFFECTS.has(importedNames.get(name) ?? name));
        const data = { count: String(effects.length), limit: String(limit) };
        if (effects.length > limit) {
          context.report({ node: effects[limit].node, messageId: "newEffect", data });
        } else if (effects.length < limit) {
          context.report({ node: programNode, messageId: "tighten", data });
        }
      },
    };
  },
};
