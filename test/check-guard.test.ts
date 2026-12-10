// The Bash guard in .claude/hooks/check-guard.mjs, run as Claude Code runs it: the tool call as JSON
// on stdin, exit code 2 to refuse. Pushes are judged in a scratch repository with its own stamp.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOOK = path.join(ROOT, ".claude/hooks/check-guard.mjs");
const STAMP = path.join(ROOT, "scripts/check-stamp.mjs");

function guard(command: string, cwd = ROOT) {
  const run = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd }),
    encoding: "utf8",
  });
  return { refused: run.status === 2, message: run.stderr };
}

describe("a filtered pnpm check", () => {
  it.each([
    "pnpm check | rg error",
    "pnpm check 2>&1 | rg -i 'error|FAIL'",
    "pnpm check:fix 2>&1 | rg error | head",
    "pnpm run check | grep -v ok",
    "cd /repo && pnpm check 2>&1 | head -20",
  ])("is refused: %s", (command) => {
    const { refused, message } = guard(command);

    expect(refused).toBe(true);
    expect(message).toMatch(/^Run pnpm check without a filter/);
  });

  it.each([
    "pnpm check",
    "pnpm check 2>&1 | tail -40",
    "pnpm check || echo failed",
    "pnpm check && git diff | head",
    "pnpm test:web 2>&1 | rg 'Tests '",
  ])("is allowed: %s", (command) => {
    expect(guard(command).refused).toBe(false);
  });
});

describe("a push", () => {
  let repo: string;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const passCheck = () => execFileSync("node", [STAMP], { cwd: repo });
  const write = (file: string, text: string) => writeFileSync(path.join(repo, file), text);

  beforeEach(() => {
    repo = mkdtempSync(path.join(tmpdir(), "check-guard-"));
    git("init", "-q");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    write(".gitignore", ".data\n");
    write("a.ts", "export const a = 1;\n");
    git("add", "-A");
    git("commit", "-qm", "first");
  });

  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it("is refused before pnpm check has passed here", () => {
    const { refused, message } = guard("git push -u origin work", repo);

    expect(refused).toBe(true);
    expect(message).toMatch(/^pnpm check hasn't passed on what this pushes/);
  });

  it("goes through when pnpm check passed on the commit", () => {
    passCheck();

    expect(guard("git push -u origin work", repo).refused).toBe(false);
  });

  it("is refused after a commit that changed what passed", () => {
    passCheck();
    write("a.ts", "export const a = 2;\n");
    git("commit", "-qam", "second");

    expect(guard("git push", repo).refused).toBe(true);
  });

  it("judges the working folder when the same command commits first", () => {
    write("b.ts", "export const b = 1;\n");
    passCheck();
    const commitAndPush = "git add -A && git commit -qm second && git push";

    expect(guard(commitAndPush, repo).refused).toBe(false);
    write("b.ts", "export const b = 2;\n");
    expect(guard(commitAndPush, repo).refused).toBe(true);
  });

  it("leaves the real index alone", () => {
    write("b.ts", "export const b = 1;\n");
    passCheck();

    expect(git("status", "--short")).toBe("?? b.ts\n");
  });

  it.each([
    "git log --oneline && git status",
    'git commit -qm "Fix; git push refused it"',
    "python3 - <<'EOF'\nprint('refuses `git push` until')\nEOF\npnpm check",
  ])("is not read into another command: %s", (command) => {
    expect(guard(command, repo).refused).toBe(false);
  });
});
