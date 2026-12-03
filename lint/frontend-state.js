import { readFileSync } from "node:fs";
import path from "node:path";

const DEFAULT_MAX_USE_STATE = 4;
const DEFAULT_MAX_STATEFUL_EFFECTS = 1;

const EFFECT_HOOKS = new Set(["useEffect", "useLayoutEffect"]);

const allowlists = new Map();

function readAllowlist(file) {
  if (!allowlists.has(file)) {
    const entries = JSON.parse(readFileSync(file, "utf8"));
    const byFile = new Map();
    for (const entry of entries) {
      if (typeof entry.file === "string") {
        byFile.set(entry.file, entry);
      }
    }
    allowlists.set(file, byFile);
  }
  return allowlists.get(file);
}

function toRepoPath(cwd, file) {
  return path.relative(cwd, file).split(path.sep).join("/");
}

/** Returns the hook name if `node` calls `name(...)` or `React.name(...)`, else undefined */
function hookCallName(node) {
  if (node.callee.type === "Identifier") return node.callee.name;
  if (
    node.callee.type === "MemberExpression" &&
    !node.callee.computed &&
    node.callee.property.type === "Identifier"
  ) {
    return node.callee.property.name;
  }
  return undefined;
}

/** Extracts the setter identifier from `const [value, setValue] = useState(...)` */
function setterNameFromUseState(callNode) {
  let current = callNode.parent;
  while (
    current &&
    (current.type === "TSAsExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "TSNonNullExpression" ||
      current.type === "ParenthesizedExpression")
  ) {
    current = current.parent;
  }
  if (!current || current.type !== "VariableDeclarator") return undefined;
  if (current.id.type !== "ArrayPattern") return undefined;
  const setter = current.id.elements[1];
  return setter && setter.type === "Identifier" ? setter.name : undefined;
}

/**
 * Keeps UI state decisions out of tangled `useState` + `useEffect` chains inside components and
 * hooks (see CODING_STANDARDS.md, "Decisions live in plain modules").
 *
 * Flags files that exceed the `useState` or stateful-`useEffect` ceilings, and enforces that
 * entries in `lint/frontend-state-allowlist.json` are shrink-only (never looser than actual).
 */
export const frontendState = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Cap useState calls and useEffect hooks that call local useState setters, with a shrink-only allowlist.",
    },
    schema: [
      {
        type: "object",
        properties: {
          allowlist: { type: "string" },
          maxUseState: { type: "integer", minimum: 0 },
          maxStatefulEffects: { type: "integer", minimum: 0 },
        },
        required: ["allowlist"],
        additionalProperties: false,
      },
    ],
    messages: {
      tooManyUseState:
        "File has {{count}} useState calls (limit {{limit}}). Move state decisions into a plain tested module (see CODING_STANDARDS.md).",
      tooManyStatefulEffects:
        "File has {{count}} useEffect hooks calling local useState setters (limit {{limit}}). Move state transitions into a plain tested module (see CODING_STANDARDS.md).",
      tightenUseState:
        "File now has {{count}} useState calls, below its allowlist cap of {{cap}} in lint/frontend-state-allowlist.json. Lower maxUseState (or remove the entry if <= {{defaultMax}}).",
      tightenStatefulEffects:
        "File now has {{count}} stateful useEffect hooks, below its allowlist cap of {{cap}} in lint/frontend-state-allowlist.json. Lower maxStatefulEffects (or remove the entry if <= {{defaultMax}}).",
    },
  },
  create(context) {
    const options = context.options[0];
    const defaultMaxUseState = options.maxUseState ?? DEFAULT_MAX_USE_STATE;
    const defaultMaxStatefulEffects = options.maxStatefulEffects ?? DEFAULT_MAX_STATEFUL_EFFECTS;
    const allowlistPath = path.resolve(context.cwd, options.allowlist);
    const entry = readAllowlist(allowlistPath).get(toRepoPath(context.cwd, context.filename));

    const useStateCalls = [];
    const setterNames = new Set();
    const effectCalls = [];
    const effectStack = [];

    return {
      CallExpression(node) {
        const hook = hookCallName(node);
        if (hook === "useState") {
          useStateCalls.push(node);
          const setter = setterNameFromUseState(node);
          if (setter) setterNames.add(setter);
        } else if (hook && EFFECT_HOOKS.has(hook)) {
          const record = { node, calledNames: new Set() };
          effectCalls.push(record);
          effectStack.push(record);
        }

        if (effectStack.length > 0 && node.callee.type === "Identifier") {
          for (const active of effectStack) {
            active.calledNames.add(node.callee.name);
          }
        }
      },
      "CallExpression:exit"(node) {
        if (effectStack.length > 0 && effectStack[effectStack.length - 1].node === node) {
          effectStack.pop();
        }
      },
      "Program:exit"(programNode) {
        const maxUseState =
          typeof entry?.maxUseState === "number" ? entry.maxUseState : defaultMaxUseState;
        const maxStatefulEffects =
          typeof entry?.maxStatefulEffects === "number"
            ? entry.maxStatefulEffects
            : defaultMaxStatefulEffects;

        if (useStateCalls.length > maxUseState) {
          context.report({
            node: useStateCalls[maxUseState],
            messageId: "tooManyUseState",
            data: { count: String(useStateCalls.length), limit: String(maxUseState) },
          });
        } else if (
          typeof entry?.maxUseState === "number" &&
          useStateCalls.length < entry.maxUseState
        ) {
          context.report({
            node: programNode,
            messageId: "tightenUseState",
            data: {
              count: String(useStateCalls.length),
              cap: String(entry.maxUseState),
              defaultMax: String(defaultMaxUseState),
            },
          });
        }

        const statefulEffects = effectCalls.filter((effect) => {
          for (const name of effect.calledNames) {
            if (setterNames.has(name)) return true;
          }
          return false;
        });

        if (statefulEffects.length > maxStatefulEffects) {
          context.report({
            node: statefulEffects[maxStatefulEffects].node,
            messageId: "tooManyStatefulEffects",
            data: { count: String(statefulEffects.length), limit: String(maxStatefulEffects) },
          });
        } else if (
          typeof entry?.maxStatefulEffects === "number" &&
          statefulEffects.length < entry.maxStatefulEffects
        ) {
          context.report({
            node: programNode,
            messageId: "tightenStatefulEffects",
            data: {
              count: String(statefulEffects.length),
              cap: String(entry.maxStatefulEffects),
              defaultMax: String(defaultMaxStatefulEffects),
            },
          });
        }
      },
    };
  },
};
