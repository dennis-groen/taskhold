import { readFileSync } from "node:fs";
import path from "node:path";

const DIRECTIVE =
  /^[\s/*]*((?:oxlint|eslint)-disable\S*|@ts-(?:expect-error|ignore|nocheck)|biome-ignore\S*)(.*)$/s;

/** Extracts the normalized directive string from a comment body, or undefined if not a directive */
export function directiveOf(comment) {
  const match = DIRECTIVE.exec(comment);
  if (!match) return undefined;
  return `${match[1]}${match[2]}`.replace(/\s+/g, " ").replace(/[\s*]+$/, "");
}

const allowlists = new Map();

function readAllowlist(file) {
  if (!allowlists.has(file)) {
    const entries = JSON.parse(readFileSync(file, "utf8"));
    allowlists.set(
      file,
      new Set(
        entries
          .filter((entry) => typeof entry.reason === "string" && entry.reason.trim().length > 0)
          .map((entry) => `${entry.file}\0${entry.directive}`),
      ),
    );
  }
  return allowlists.get(file);
}

function toRepoPath(cwd, file) {
  return path.relative(cwd, file).split(path.sep).join("/");
}

/**
 * Fails any lint disable directive or TS suppression comment not listed in the allowlist
 * for that file with a written reason.
 */
export const allowedDirectives = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow lint-disable and TS-suppression directives unless registered in the allowlist with a reason.",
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
      directive:
        "'{{directive}}' is not in lint/allowed-directives.json for this file. Fix the code instead, or register the directive with a reason.",
    },
  },
  create(context) {
    const allowlistPath = path.resolve(context.cwd, context.options[0].allowlist);
    const allowed = readAllowlist(allowlistPath);
    const file = toRepoPath(context.cwd, context.filename);
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const directive = directiveOf(comment.value);
          if (directive === undefined) continue;
          if (!allowed.has(`${file}\0${directive}`)) {
            context.report({
              loc: comment.loc,
              messageId: "directive",
              data: { directive },
            });
          }
        }
      },
    };
  },
};
