import { readFileSync } from "node:fs";
import path from "node:path";

const DEFAULT_MAX_USE_STATE = 4;
const DEFAULT_MAX_STATEFUL_EFFECTS = 1;
const DEFAULT_MAX_CARRIED = 1;

/** Hooks and components, where a carried variable is state outside useState: not plain modules */
const HOOK_OR_COMPONENT = /(\.tsx|\/use-[^/]*\.ts|\.hooks\.ts)$/;

const FUNCTIONS = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];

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

/** The variables' names, for a message */
function namesOf(variables) {
  return { names: variables.map((each) => each.name).join(", ") };
}

/**
 * Reports `found` past its ceiling: the allowlist entry's `key` when it has one, else `defaultMax`.
 * An entry looser than what's found is reported too, so the allowlist only shrinks.
 */
function checkCeiling(context, { programNode, entry, key, defaultMax, found, messages, data }) {
  const [over, tighten] = messages;
  const cap = typeof entry?.[key] === "number" ? entry[key] : undefined;
  const limit = cap ?? defaultMax;
  if (found.length > limit) {
    context.report({
      node: found[limit],
      messageId: over,
      data: { count: String(found.length), limit: String(limit), ...data },
    });
  } else if (cap !== undefined && found.length < cap) {
    context.report({
      node: programNode,
      messageId: tighten,
      data: { count: String(found.length), cap: String(cap), defaultMax: String(defaultMax) },
    });
  }
}

/** The names a declaration binds, destructuring included */
function boundNames(pattern, names = []) {
  if (!pattern) return names;
  if (pattern.type === "Identifier") names.push(pattern.name);
  else if (pattern.type === "ObjectPattern")
    for (const property of pattern.properties)
      boundNames(property.value ?? property.argument, names);
  else if (pattern.type === "ArrayPattern")
    for (const element of pattern.elements) boundNames(element, names);
  else if (pattern.type === "RestElement") boundNames(pattern.argument, names);
  else if (pattern.type === "AssignmentPattern") boundNames(pattern.left, names);
  return names;
}

/**
 * Finds carried variables: `let` bindings that a function nested inside their own scope assigns.
 * A flag an effect's listener sets (`let stopped`), the element a click handler remembers (a
 * module-level `let lastShown`): state that lives across events outside useState, where no test
 * reaches it. Scopes are functions (and the module); a name declared again closer in, as a
 * parameter or a const, hides an outer one. Resolved at the end, since a function can assign a
 * module-level `let` declared below it.
 */
function carriedVariableTracker() {
  const program = { lets: new Set(), others: new Set(), parent: null };
  let scope = program;
  const assignments = [];
  const declare = (names, kind) => {
    for (const name of names) (kind === "let" ? scope.lets : scope.others).add(name);
  };
  const assigned = (node, name) => assignments.push({ node, name, scope });
  return {
    enterFunction(node) {
      scope = { lets: new Set(), others: new Set(), parent: scope };
      declare(
        node.params.flatMap((param) => boundNames(param)),
        "param",
      );
    },
    exitFunction(node) {
      scope = scope.parent;
      if (node.type === "FunctionDeclaration" && node.id) declare([node.id.name], "function");
    },
    VariableDeclaration(node) {
      for (const declarator of node.declarations) declare(boundNames(declarator.id), node.kind);
    },
    AssignmentExpression(node) {
      for (const name of boundNames(node.left)) assigned(node, name);
    },
    UpdateExpression(node) {
      if (node.argument.type === "Identifier") assigned(node, node.argument.name);
    },
    /** Each carried variable once, at the first assignment that carries it */
    carried() {
      const found = new Map();
      for (const { node, name, scope: at } of assignments) {
        let owner = at;
        while (owner && !owner.lets.has(name) && !owner.others.has(name)) owner = owner.parent;
        if (owner && owner !== at && owner.lets.has(name) && !found.has(name)) {
          found.set(name, { node, moduleLevel: owner === program });
        }
      }
      return [...found].map(([name, where]) => ({ name, ...where }));
    },
  };
}

/**
 * Keeps UI state decisions out of tangled `useState` + `useEffect` chains inside components and
 * hooks, and out of variables their callbacks change (see CODING_STANDARDS.md, "Decisions live in
 * plain modules").
 *
 * Flags files that exceed the `useState`, stateful-`useEffect` or carried-variable ceilings, and
 * enforces that entries in `lint/frontend-state-allowlist.json` are shrink-only (never looser than
 * actual).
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
          maxCarried: { type: "integer", minimum: 0 },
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
      tooManyCarried:
        "File has {{count}} variables that functions inside their scope change ({{names}}; limit {{limit}}). That's state kept across events, out of reach of tests: move the decision into a plain tested module, and have the hook or component pass it events (see CODING_STANDARDS.md, Decisions live in plain modules).",
      moduleState:
        "File has {{count}} module-level variables that its functions change ({{names}}; limit {{limit}}): state shared by every instance and kept across renders, out of reach of tests. Move the decision into a plain tested module (see CODING_STANDARDS.md, Decisions live in plain modules).",
      tightenModuleState:
        "File now has {{count}} module-level variables its functions change, below its allowlist cap of {{cap}} in lint/frontend-state-allowlist.json. Lower maxModuleState (or remove it at {{defaultMax}}).",
      tightenCarried:
        "File now has {{count}} carried variables, below its allowlist cap of {{cap}} in lint/frontend-state-allowlist.json. Lower maxCarried (or remove the entry if <= {{defaultMax}}).",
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
    const defaultMaxCarried = options.maxCarried ?? DEFAULT_MAX_CARRIED;
    const tracker = carriedVariableTracker();
    const allowlistPath = path.resolve(context.cwd, options.allowlist);
    const entry = readAllowlist(allowlistPath).get(toRepoPath(context.cwd, context.filename));

    const useStateCalls = [];
    const setterNames = new Set();
    const effectCalls = [];
    const effectStack = [];

    const functionVisitors = {};
    for (const type of FUNCTIONS) {
      functionVisitors[type] = (node) => tracker.enterFunction(node);
      functionVisitors[`${type}:exit`] = (node) => tracker.exitFunction(node);
    }

    return {
      ...functionVisitors,
      VariableDeclaration: (node) => tracker.VariableDeclaration(node),
      AssignmentExpression: (node) => tracker.AssignmentExpression(node),
      UpdateExpression: (node) => tracker.UpdateExpression(node),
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
        const ceiling = (key, defaultMax, found, messages, data = {}) =>
          checkCeiling(context, { programNode, entry, key, defaultMax, found, messages, data });
        const statefulEffects = effectCalls.filter((effect) =>
          [...effect.calledNames].some((name) => setterNames.has(name)),
        );
        ceiling("maxUseState", defaultMaxUseState, useStateCalls, [
          "tooManyUseState",
          "tightenUseState",
        ]);
        ceiling(
          "maxStatefulEffects",
          defaultMaxStatefulEffects,
          statefulEffects.map((effect) => effect.node),
          ["tooManyStatefulEffects", "tightenStatefulEffects"],
        );

        const carried = HOOK_OR_COMPONENT.test(context.filename) ? tracker.carried() : [];
        const moduleState = carried.filter((each) => each.moduleLevel);
        ceiling(
          "maxModuleState",
          0,
          moduleState.map((each) => each.node),
          ["moduleState", "tightenModuleState"],
          namesOf(moduleState),
        );
        ceiling(
          "maxCarried",
          defaultMaxCarried,
          carried.map((each) => each.node),
          ["tooManyCarried", "tightenCarried"],
          namesOf(carried),
        );
      },
    };
  },
};
