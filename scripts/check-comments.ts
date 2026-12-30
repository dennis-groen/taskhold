import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseSync } from "oxc-parser";
import { isScalar, Lexer, parseAllDocuments, visit } from "yaml";

const GENERATED = [
  /^apps\/web\/src\/routeTree\.gen\.ts$/,
  /^apps\/api\/drizzle\//,
  /^pnpm-lock\.yaml$/,
];
const WITHOUT_COMMENTS =
  /\.(?:md|png|webp|webmanifest|patch)$|(?:^|\/)(?:\.node-version|[A-Z_]*LICENSE)$/;
const OWN_URL =
  /^https?:\/\/(?:[^/]*\.)?lunexa\.dev(?:[/:?#]|$)|^https?:\/\/github\.com\/dennis-groen\//i;

const YAML_MARKERS = new Set(["\u0002", "\u0018", "\u001f", "\ufeff"]);

type Span = { start: number; end: number };
type FoundComment = Span & { text: string; line: number };

const LANGUAGES: [RegExp, (source: string, file: string) => Span[]][] = [
  [/\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/, scriptComments],
  [/\.css$/, cssComments],
  [/\.(?:json|jsonc)$/, jsonComments],
  [/\.(?:html|svg)$/, markupComments],
  [/\.ya?ml$/, yamlComments],
  [/\.(?:sh|bash)$/, shellComments],
  [/(?:^|\/)(?:Dockerfile[^/]*|\.gitignore|\.dockerignore|\.gitattributes|\.env[^/]*)$/, hashLines],
];

function matches(source: string, pattern: RegExp, isComment: (text: string) => boolean): Span[] {
  return [...source.matchAll(pattern)]
    .filter(([text]) => isComment(text))
    .map((match) => ({ start: match.index, end: match.index + match[0].length }));
}

function scriptComments(source: string, file: string): Span[] {
  const { comments, errors } = parseSync(file, source);
  if (errors.length > 0) throw new Error(`${file}: ${errors[0]?.message}`);
  return comments.map(({ start, end }) => ({ start, end }));
}

function cssComments(source: string): Span[] {
  const tokens = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?(?:\*\/|$)/g;
  return matches(source, tokens, (text) => text.startsWith("/*"));
}

function jsonComments(source: string): Span[] {
  const tokens = /"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;
  return matches(source, tokens, (text) => text.startsWith("/"));
}

function markupComments(source: string): Span[] {
  return matches(source, /<!--[\s\S]*?(?:-->|$)/g, () => true);
}

function hashLines(source: string): Span[] {
  return matches(source, /(?<=^[ \t]*)#[^\n]*/gm, () => true);
}

function shellComments(source: string): Span[] {
  const tokens =
    /<<-?[ \t]*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2(?=\n|$)|\\[\s\S]|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|(?<![^\s;&|()])#[^\n]*/g;
  return matches(source, tokens, (text) => text.startsWith("#"));
}

function yamlComments(source: string): Span[] {
  const found: Span[] = [];
  let offset = 0;
  for (const token of new Lexer().lex(source)) {
    if (YAML_MARKERS.has(token)) continue;
    if (token.startsWith("#") && source.startsWith(token, offset)) {
      found.push({ start: offset, end: offset + token.length });
    }
    offset += token.length;
  }
  for (const document of parseAllDocuments(source)) {
    visit(document, {
      Pair(_, { key, value }) {
        if (!isScalar(key) || key.value !== "run" || !isScalar(value) || !value.range) return;
        if (value.type !== "BLOCK_LITERAL" && value.type !== "BLOCK_FOLDED") return;
        const [start, end] = value.range;
        const body = source.indexOf("\n", start) + 1;
        for (const comment of shellComments(source.slice(body, end))) {
          found.push({ start: body + comment.start, end: body + comment.end });
        }
      },
    });
  }
  return found;
}

function isExternalUrl(text: string): boolean {
  if (!URL.canParse(text) || OWN_URL.test(text)) return false;
  const { hostname } = new URL(text);
  return (
    /\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(hostname) &&
    !/(?:^|\.)(?:example\.(?:com|net|org)|example|test|invalid|local|localhost|internal)$/i.test(
      hostname,
    )
  );
}

function hasExternalUrl(text: string): boolean {
  return (text.match(/\bhttps?:\/\/[^\s"'`<>)\]}]+/gi) ?? []).some(isExternalUrl);
}

export function commentProblems(file: string, source: string): FoundComment[] {
  const language = LANGUAGES.find(([pattern]) => pattern.test(file));
  if (!language) throw new Error(`${file}: teach scripts/check-comments.ts this file type`);
  return language[1](source, file)
    .map(({ start, end }) => ({ start, end, text: source.slice(start, end) }))
    .filter(({ start, text }) => !(start === 0 && text.startsWith("#!")) && !hasExternalUrl(text))
    .map((comment) => ({ ...comment, line: source.slice(0, comment.start).split("\n").length }));
}

function checkedFiles(root: string): string[] {
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file && existsSync(path.join(root, file)))
    .filter((file) => !WITHOUT_COMMENTS.test(file) && !GENERATED.some((each) => each.test(file)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(import.meta.dirname, "..");
  const problems = checkedFiles(root).flatMap((file) =>
    commentProblems(file, readFileSync(path.join(root, file), "utf8")).map(
      ({ line, text }) => `${file}:${line}: ${text.replace(/\s+/g, " ").slice(0, 120)}`,
    ),
  );
  if (problems.length > 0) {
    process.stderr.write(
      `${problems.join("\n")}\n\n${problems.length} comments without an external http(s) URL. ` +
        "Delete each one, or link the upstream issue, spec or docs page it depends on (CODING_STANDARDS.md, Comments).\n",
    );
    process.exitCode = 1;
  }
}
