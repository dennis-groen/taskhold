import { readFileSync } from "node:fs";

import { headTree, passedTree, repoRoot, workingTree } from "../../scripts/check-stamp.mjs";

const { tool_input: input, cwd } = JSON.parse(readFileSync(0, "utf8"));
const command = String(input?.command ?? "")
  .replaceAll(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "")
  .replaceAll(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "''")
  .replaceAll(/\d?>&\d/g, "");

const block = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};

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
