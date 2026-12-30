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

export function repoRoot(cwd) {
  try {
    return git(cwd, ["rev-parse", "--show-toplevel"]);
  } catch {
    return null;
  }
}

export function workingTree(root) {
  const scratch = mkdtempSync(path.join(tmpdir(), "check-stamp-"));
  const index = path.join(scratch, "index");
  try {
    const real = path.resolve(root, git(root, ["rev-parse", "--git-path", "index"]));
    if (existsSync(real)) copyFileSync(real, index);
    git(root, ["add", "-A"], { GIT_INDEX_FILE: index });
    return git(root, ["write-tree"], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function headTree(root) {
  try {
    return git(root, ["rev-parse", "HEAD^{tree}"]);
  } catch {
    return null;
  }
}

export function passedTree(root) {
  const file = stampPath(root);
  return existsSync(file) ? readFileSync(file, "utf8").trim() || null : null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = repoRoot(process.cwd());
  if (root) {
    mkdirSync(path.dirname(stampPath(root)), { recursive: true });
    writeFileSync(stampPath(root), `${workingTree(root)}\n`);
  }
}
