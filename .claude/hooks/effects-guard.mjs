import { readFileSync } from "node:fs";

const { tool_input: input } = JSON.parse(readFileSync(0, "utf8"));
const command = String(input?.command ?? "");

const start = String.raw`(?:^|[;&|(])\s*`;
const writes = [
  /\bsed\b[^\n]*\s(?:-[a-zA-Z]*i|--in-place)[^\n]*effects-allowlist\.json/,
  />\|?\s*["']?[^\s"'<>]*effects-allowlist\.json/,
  new RegExp(String.raw`${start}(?:tee|mv|cp|rm)\b[^\n]*effects-allowlist\.json`, "m"),
  new RegExp(String.raw`${start}(?:python3?|node|perl|ruby)\b[\s\S]*effects-allowlist\.json`, "m"),
];

if (writes.some((write) => write.test(command))) {
  process.stderr.write(
    "Change lint/effects-allowlist.json with the Edit tool: Claude Code then asks the user, who " +
      "decides on every new effect. See CODING_STANDARDS.md, Effects.\n",
  );
  process.exit(2);
}
