const TIMER_MODULES = new Set(["node:timers/promises", "timers/promises"]);
const GLOBAL_OBJECTS = new Set(["globalThis", "window", "self"]);

/** The property a member expression reads, as `a.name` or `a["name"]`, else undefined */
function propertyName(node) {
  if (node.type !== "MemberExpression") return undefined;
  if (!node.computed) return node.property.name;
  return node.property.type === "Literal" ? node.property.value : undefined;
}

function isSetTimeout(callee) {
  if (callee.type === "Identifier") return callee.name === "setTimeout";
  return (
    propertyName(callee) === "setTimeout" &&
    callee.object.type === "Identifier" &&
    GLOBAL_OBJECTS.has(callee.object.name)
  );
}

/** No delay, or a written 0: lets queued work run, however long that takes */
function yieldsOnly(delay) {
  return delay === undefined || (delay.type === "Literal" && delay.value === 0);
}

/**
 * Keeps tests from waiting a set time for something to happen (or not to): too short on a busy
 * machine, which fails at random, and wasted on a fast one. See docs/TESTING_STANDARDS.md, "Wait
 * for the thing, not for a time".
 */
export const noFixedWait = {
  meta: {
    type: "problem",
    docs: { description: "Disallow waiting a set time in tests." },
    schema: [],
    messages: {
      wait: "Don't wait a set time in a test: it fails at random on a busy machine. Wait for the thing itself (vi.waitFor, an event, a promise the test resolves), or to show nothing came, for something sent after it. See docs/TESTING_STANDARDS.md, Wait for the thing, not for a time.",
    },
  },
  create(context) {
    const report = (node) => context.report({ node, messageId: "wait" });
    return {
      ImportDeclaration(node) {
        if (!TIMER_MODULES.has(node.source.value)) return;
        // setImmediate only lets queued work run
        const waits = node.specifiers.some(
          (each) => each.type !== "ImportSpecifier" || each.imported.name !== "setImmediate",
        );
        if (waits) report(node);
      },
      CallExpression(node) {
        const playwrightWait = propertyName(node.callee) === "waitForTimeout";
        if (playwrightWait || (isSetTimeout(node.callee) && !yieldsOnly(node.arguments[1]))) {
          report(node);
        }
      },
    };
  },
};
