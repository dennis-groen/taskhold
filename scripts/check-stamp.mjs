// Records the tree `pnpm check` last passed on, so the push guard (.claude/hooks/check-guard.mjs)
// can tell whether what's being pushed was checked. Run as the last step of `pnpm check`: it only
// runs when every step before it passed. `pnpm verify` records its passes here too.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const git = (cwd, args, env) =>
  execFileSync("git", args, { cwd, env: { ...process.env, ...env }, encoding: "utf8" }).trim();

const stampPath = (root) => path.join(root, ".data", "check-passed");

/** The repository's top folder, or null outside one */
export function repoRoot(cwd) {
  try {
    return git(cwd, ["rev-parse", "--show-toplevel"]);
  } catch {
    return null;
  }
}

/**
 * The tree `git add -A && git commit` would make from the working folder now, built in a scratch
 * index so the real one is left alone
 */
export function workingTree(root) {
  const scratch = mkdtempSync(path.join(tmpdir(), "check-stamp-"));
  const index = path.join(scratch, "index");
  try {
    const real = path.resolve(root, git(root, ["rev-parse", "--git-path", "index"]));
    // Starting from the real index lets git skip rehashing files whose stat hasn't changed
    if (existsSync(real)) copyFileSync(real, index);
    git(root, ["add", "-A"], { GIT_INDEX_FILE: index });
    return git(root, ["write-tree"], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** HEAD's tree, or null before the first commit */
export function headTree(root) {
  try {
    return git(root, ["rev-parse", "HEAD^{tree}"]);
  } catch {
    return null;
  }
}

/** The tree `pnpm check` last passed on, or null if it hasn't passed here */
export function passedTree(root) {
  const file = stampPath(root);
  return existsSync(file) ? readFileSync(file, "utf8").trim() || null : null;
}

/** Records that every check passed on `tree` */
export function recordPass(root, tree) {
  mkdirSync(path.dirname(stampPath(root)), { recursive: true });
  writeFileSync(stampPath(root), `${tree}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = repoRoot(process.cwd());
  if (root) recordPass(root, workingTree(root));
}
