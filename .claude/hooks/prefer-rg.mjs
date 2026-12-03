// PreToolUse hook for Bash: sends recursive grep to rg. `grep -r` reads gitignored build output
// (apps/web/dist, 190 KB of minified JS in one search), and zsh fails an unquoted `--include=*.ts`
// with "no matches found". rg skips what .gitignore lists and takes globs with -g.
import { readFileSync } from "node:fs";

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8"));
const command = String(input?.command ?? "");

// A grep (not `git grep`) at the start of a command, with -r/-R in its flags, --recursive or --include
const recursiveGrep =
  /(?:^|[;&|(`]|\$\()\s*grep\s+(?:-[a-zA-Z]*[rR]|(?:\S+\s+)*--(?:recursive|include)\b)/m;

if (recursiveGrep.test(command)) {
  process.stderr.write(
    "Use rg instead of grep -r: it skips gitignored build output (apps/web/dist) and takes " +
      "globs without zsh expanding them. For example: rg -n 'pattern' apps -g '*.ts' -g '*.tsx'\n",
  );
  process.exit(2);
}
