import { describe, expect, it } from "vitest";

import { commentProblems } from "../scripts/check-comments.ts";

function lines(file: string, source: string): number[] {
  return commentProblems(file, source).map(({ line }) => line);
}

const slashes = "/".repeat(2);

describe("comments", () => {
  it("need an external URL, suppressions included", () => {
    const source = [
      `${slashes} why`,
      `${slashes} TODO: later`,
      `${slashes} @ts-expect-error`,
      `${slashes} oxlint-disable-next-line no-console -- noisy`,
      `/* eslint-disable */`,
      `${slashes} @ts-expect-error https://github.com/microsoft/TypeScript/issues/1`,
      `${slashes} https://vite.dev/config/`,
    ].join("\n");
    expect(lines("a.ts", source)).toEqual([1, 2, 3, 4, 5]);
  });

  it.each([
    "http://",
    "https://localhost:3000/x",
    "https://push.example/x",
    "https://127.0.0.1/x",
    "https://taskhold.lunexa.dev/x",
    "https://github.com/dennis-groen/taskhold/issues/1",
  ])("don't count %s as an external URL", (url) => {
    expect(lines("a.ts", `${slashes} ${url}`)).toEqual([1]);
  });

  it("are told apart from strings, templates, regexes and JSX text", () => {
    const source = [
      `const a = "${slashes} no", b = \`/* no */\`, c = /[/]{2}/;`,
      `const d = <p>${slashes} no</p>;`,
      `const e = <p>{/* yes */}</p>;`,
    ].join("\n");
    expect(lines("a.tsx", source)).toEqual([3]);
  });

  it("allow a shebang on line 1 only", () => {
    expect(lines("a.mjs", "#!/usr/bin/env node\nlet a;\n")).toEqual([]);
    expect(lines("a.sh", "#!/bin/sh\necho 1\n#!/bin/sh\n")).toEqual([3]);
  });

  it.each([
    ["a.css", 'a { content: "/* no */"; }\n/* yes */\n', [2]],
    ["a.json", `{ "a": "${slashes} no" } ${slashes} yes\n`, [1]],
    ["a.html", '<a href="#x">\n<!-- yes --></a>\n', [2]],
    [".env.example", "A=b#c\n# yes\n", [2]],
    ["Dockerfile", "RUN echo '#no'\n  # yes\n", [2]],
    ["a.sh", `echo "# no" $# \${a#b} '# no' # yes\ncat <<EOF\n# no\nEOF\n# yes\n`, [1, 5]],
    ["a.yml", "a: 'b # no' # yes\nsteps:\n  - run: |\n      echo '# no'\n      # yes\n", [1, 5]],
  ])("are found in %s", (file, source, expected) => {
    expect(lines(file, source)).toEqual(expected);
  });

  it("fail for a file type the check doesn't know, so none slips past", () => {
    expect(() => commentProblems("a.py", "")).toThrow("teach scripts/check-comments.ts");
  });
});
