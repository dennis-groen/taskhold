import { readFileSync } from "node:fs";

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8"));
const command = String(input?.command ?? "");

const recursiveGrep =
  /(?:^|[;&|(`]|\$\()\s*grep\s+(?:-[a-zA-Z]*[rR]|(?:\S+\s+)*--(?:recursive|include)\b)/m;

if (recursiveGrep.test(command)) {
  process.stderr.write(
    "Use rg instead of grep -r: it skips gitignored build output (apps/web/dist) and takes " +
      "globs without zsh expanding them. For example: rg -n 'pattern' apps -g '*.ts' -g '*.tsx'\n",
  );
  process.exit(2);
}
