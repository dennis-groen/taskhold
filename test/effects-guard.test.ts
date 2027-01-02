import { spawnSync } from "node:child_process";
import path from "node:path";

import { describe, expect, it } from "vitest";

const HOOK = path.resolve(import.meta.dirname, "../.claude/hooks/effects-guard.mjs");

function guard(command: string) {
  const run = spawnSync("node", [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
    encoding: "utf8",
  });
  return { status: run.status, message: run.stderr };
}

describe("a shell command on the effects allowlist", () => {
  it.each([
    "sed -i 's/1/2/' lint/effects-allowlist.json",
    "cd /repo && sed -E -i.bak 's/1/2/' lint/effects-allowlist.json",
    "echo '[]' > lint/effects-allowlist.json",
    "cat <<'EOF' > \"lint/effects-allowlist.json\"\n[]\nEOF",
    "jq . a.json | tee lint/effects-allowlist.json",
    "jq . a.json > b.json && mv b.json lint/effects-allowlist.json",
    "python3 - <<'EOF'\nopen('lint/effects-allowlist.json', 'w').write('[]')\nEOF",
    "node -e \"fs.writeFileSync('lint/effects-allowlist.json', '[]')\"",
  ])("is refused when it writes: %s", (command) => {
    const { status, message } = guard(command);

    expect(status).toBe(2);
    expect(message).toMatch(/with the Edit tool/);
  });

  it.each([
    "cat lint/effects-allowlist.json",
    "rg -n Dock lint/effects-allowlist.json 2>/dev/null",
    "sed -n 1,20p lint/effects-allowlist.json",
    "jq length lint/effects-allowlist.json > count.txt",
    "git add lint/effects-allowlist.json",
    "git commit -F - <<'EOF'\nLower a cap in lint/effects-allowlist.json\n\nCo-Authored-By: A <a@example.com>\nEOF",
    "sed -i 's/1/2/' lint/frontend-state-allowlist.json",
  ])("is allowed when it only reads, or writes something else: %s", (command) => {
    expect(guard(command).status).toBe(0);
  });
});
