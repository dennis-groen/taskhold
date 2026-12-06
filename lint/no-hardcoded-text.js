// Words people see come from messages/*.json through Paraglide's `m` functions, so every language
// gets them (ARCHITECTURE.md, "Words on screen"). This flags English written straight into the web
// app: JSX text, text-bearing props, label-like object fields, and string literals that read as a
// sentence.

const MESSAGE =
  "Put words people see in apps/web/messages/en.json and call m.<key>() instead (ARCHITECTURE.md, Words on screen).";

// Props and object fields that hold words for people, whatever their length
const TEXT_NAMES = new Set([
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "placeholder",
  "title",
  "alt",
  "label",
  "sub",
  "description",
  "detail",
  "hint",
  "message",
  "body",
  "confirmLabel",
  "submitLabel",
  "cancelLabel",
  "heading",
  "eyebrow",
  "note",
  "what",
  "failure",
]);

// The app's name is the same in every language
const BRAND = "taskhold";

/** A list of CSS classes, "text-area-fg md:px-2", not words: at least one is a utility class */
const UTILITY =
  /^(-?(bg|text|border|ring|outline|fill|stroke|p[xytrbl]?|m[xytrbl]?|gap|space|size|[wh]|min|max|rounded|font|leading|tracking|items|justify|self|place|content|shadow|opacity|z|top|left|right|bottom|inset|translate|scale|rotate|grid|col|row|flex|basis|grow|shrink|order|overflow|whitespace|truncate|line|decoration|underline|transition|duration|ease|animate|cursor|select|pointer|sr|not|in|data|aria|group|peer)-|[\w-]*:)/;
const looksLikeClasses = (text) =>
  !/\p{Lu}/u.test(text) &&
  /^[\w:[\]()/.%#-]+( [\w:[\]()/.%#-]+)*$/.test(text) &&
  text.split(" ").some((name) => UTILITY.test(name));

/** Letters a person would read: at least two in a row */
const hasWords = (text) =>
  /\p{L}{2,}/u.test(text) && text.trim() !== BRAND && !looksLikeClasses(text.trim());

/** Two or more words with a capital or a full stop: a sentence, not an id or a class list */
function readsAsProse(text) {
  if (!/\p{L}+ \p{L}+/u.test(text)) return false;
  if (/(^|\s)[\w-]*[:[\]/][\w[\]/:.%-]*/.test(text)) return false;
  return /(^|\s)\p{Lu}\p{Ll}/u.test(text) || /[.!?…]$/.test(text.trim()) || /'\p{L}/u.test(text);
}

function templateText(node) {
  return node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join(" ");
}

function textOf(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral") return templateText(node);
  return null;
}

/** Strings inside these are for developers or the machine, never shown */
function isExempt(node) {
  // `export … from "./x.ts"`
  if (node.parent?.source === node) return true;
  for (let current = node.parent; current; current = current.parent) {
    switch (current.type) {
      case "ImportDeclaration":
      case "ImportExpression":
      case "TSLiteralType":
      case "TSTypeAnnotation":
      case "TSTypeAliasDeclaration":
      case "TSInterfaceDeclaration":
        return true;
      case "NewExpression":
        if (current.callee.type === "Identifier" && current.callee.name.endsWith("Error")) {
          return true;
        }
        break;
      case "CallExpression": {
        const callee = current.callee;
        // An Error subclass's constructor passing its message on
        if (callee.type === "Super") return true;
        const name =
          callee.type === "Identifier"
            ? callee.name
            : callee.type === "MemberExpression" && callee.property.type === "Identifier"
              ? callee.property.name
              : "";
        if (
          /^(cn|cva|querySelector|querySelectorAll|matchMedia|addEventListener|log|warn|error|info|debug|captureException|captureMessage|setAttribute|getAttribute)$/.test(
            name,
          )
        ) {
          return true;
        }
        break;
      }
      case "JSXAttribute":
        return current.name.name === "className";
      default:
        break;
    }
  }
  return false;
}

function propertyName(node) {
  const parent = node.parent;
  if (parent?.type === "Property" && parent.value === node && !parent.computed) {
    if (parent.key.type === "Identifier") return parent.key.name;
    if (parent.key.type === "Literal") return String(parent.key.value);
  }
  return null;
}

/**
 * The expression a string stands for once its choices are made: `a ? "Done" : "Open"` and
 * `label ?? "Today"` stand where the string would. Null when the string is only a condition.
 */
function outermost(node) {
  let current = node;
  while (
    current.parent &&
    (current.parent.type === "ConditionalExpression" ||
      current.parent.type === "LogicalExpression" ||
      current.parent.type === "ParenthesizedExpression")
  ) {
    if (current.parent.type === "ConditionalExpression" && current.parent.test === current) {
      return null;
    }
    current = current.parent;
  }
  return current;
}

/** Shown as an element's child: `{done ? "Done" : date}`, `{label ?? "Today"}` */
function rendersAsChild(node) {
  const container = outermost(node)?.parent;
  return (
    container?.type === "JSXExpressionContainer" &&
    (container.parent?.type === "JSXElement" || container.parent?.type === "JSXFragment")
  );
}

/**
 * Whether the string sits in a prop or field that holds words (`aria-label=`, `label:`): true or
 * false for a prop, which decides it; null when it isn't in one
 */
function isTextSlot(node) {
  const value = outermost(node);
  if (!value) return null;
  const parent = value.parent;
  const attribute =
    parent?.type === "JSXAttribute"
      ? parent
      : parent?.type === "JSXExpressionContainer" && parent.parent?.type === "JSXAttribute"
        ? parent.parent
        : null;
  if (attribute) return TEXT_NAMES.has(attribute.name.name);
  const field = propertyName(value);
  return field && TEXT_NAMES.has(field) ? true : null;
}

export const noHardcodedText = {
  meta: {
    type: "problem",
    docs: { description: "English written into the web app instead of a message" },
    schema: [],
  },
  create(context) {
    function check(node) {
      const text = textOf(node);
      if (text === null || !hasWords(text) || isExempt(node)) return;
      // An object's key names a field; only its value can be words
      if (node.parent?.type === "Property" && node.parent.key === node) return;
      if (isTextSlot(node) ?? (readsAsProse(text) || rendersAsChild(node))) {
        context.report({ node, message: MESSAGE });
      }
    }
    return {
      JSXText(node) {
        if (hasWords(node.value)) context.report({ node, message: MESSAGE });
      },
      Literal: check,
      TemplateLiteral: check,
    };
  },
};
