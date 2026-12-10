// PreToolUse hook for Bash, from the retro on #74, which pushed a lint failure CI then caught:
// - `pnpm check | rg …` hid the failure. The pipe returns rg's exit code, and the filter dropped
//   the warning's own line. A plain run is short, and a failure ends its output.
// - A `git push` goes through only when `pnpm check` passed on exactly what's pushed: HEAD's
//   tree, or, when the same command commits first, the working folder's. `pnpm check` records the
//   tree it passed on in .data/check-passed (scripts/check-stamp.mjs).
import { readFileSync } from "node:fs";

import { headTree, passedTree, repoRoot, workingTree } from "../../scripts/check-stamp.mjs";

const { tool_input: input, cwd } = JSON.parse(readFileSync(0, "utf8"));
// Only the shell's own words count: heredoc bodies and quoted text (a commit message, a script
// that mentions a push) are left out, and `2>&1` would otherwise read as the end of a command
const command = String(input?.command ?? "")
  .replaceAll(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "")
  .replaceAll(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "''")
  .replaceAll(/\d?>&\d/g, "");

const block = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};

// `pnpm check`, `pnpm run check` or `pnpm check:fix`, piped into a filter
const filteredCheck = /\bpnpm\s+(?:run\s+)?check(?::fix)?\b[^;&|\n]*\|(?!\|)\s*(?:rg|grep|head)\b/;
if (filteredCheck.test(command)) {
  block(
    "Run pnpm check without a filter: a pipe returns the filter's exit code, and a pattern can drop " +
      "the line that says what failed. Its output is short, and a failing step ends it.",
  );
}

const startsCommand = String.raw`(?:^|[;&|(])\s*git\s+(?:-C\s+\S+\s+)?`;
const pushes = new RegExp(`${startsCommand}push\\b`, "m");
const commits = new RegExp(`${startsCommand}commit\\b`, "m");

if (pushes.test(command)) {
  const root = repoRoot(cwd ?? process.cwd());
  if (!root) process.exit(0);
  const pushed = commits.test(command) ? workingTree(root) : headTree(root);
  if (pushed && passedTree(root) !== pushed) {
    block(
      "pnpm check hasn't passed on what this pushes. Run pnpm check on it, fix what it reports, " +
        "then push again. It records the tree it passed on, so any later edit needs another run.",
    );
  }
}
