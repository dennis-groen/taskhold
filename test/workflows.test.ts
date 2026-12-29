// Who holds what in the GitHub workflows: a job that runs the repo's code, its packages or Claude
// never holds a token that can write, and one job answers for all of CI.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const WORKFLOWS = path.resolve(import.meta.dirname, "../.github/workflows");

type Fields = Record<string, unknown>;
type Job = { id: string; fields: Fields; steps: Fields[]; permissions: unknown };

function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown): Fields {
  return isRecord(value) ? value : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function names(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter((name) => typeof name === "string");
}

const workflows = readdirSync(WORKFLOWS)
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => {
    const parsed: unknown = parse(readFileSync(path.join(WORKFLOWS, file), "utf8"));
    return { file, fields: record(parsed) };
  });

const jobs: Job[] = workflows.flatMap(({ file, fields }) =>
  Object.entries(record(fields.jobs)).map(([name, value]) => {
    const job = record(value);
    return {
      id: `${file} ${name}`,
      fields: job,
      steps: Array.isArray(job.steps) ? job.steps.filter(isRecord) : [],
      // A job's own permissions replace the workflow's
      permissions: job.permissions ?? fields.permissions,
    };
  }),
);

/** The name of each secret a job is given, wherever in the job it's read */
function secretsOf(job: Job): string[] {
  return [...JSON.stringify(job.fields).matchAll(/\bsecrets\.(\w+)/g)].map(
    (match) => match[1] ?? "",
  );
}

function canWrite({ permissions }: Job): boolean {
  if (isRecord(permissions)) return Object.values(permissions).includes("write");
  // Without any, GitHub falls back to the repository's default, which may write
  return permissions !== "read-all";
}

// Where the shell expects a command, so a message that mentions `pnpm check` doesn't count
const PROJECT_COMMAND =
  /(?:^|[;&|(!]|\b(?:if|then|else|do|while|until))\s*(?:(?:pnpm|npm|npx|corepack|node|go run|docker (?:build|run|compose))\b|(?:(?:ba)?sh\s+)?\.{1,2}\/|\.github\/)/m;

function runsProjectCode({ steps }: Job): boolean {
  return steps.some(
    ({ uses, run }) =>
      /^(?:\.\/|anthropics\/claude-code-action@|pnpm\/action-setup@)/.test(text(uses)) ||
      PROJECT_COMMAND.test(text(run)),
  );
}

function onlyOnMain(job: Fields): boolean {
  return text(job.if).includes("github.ref == 'refs/heads/main'");
}

function idsOf(found: Job[]): string[] {
  return found.map((job) => job.id);
}

describe("workflow permissions", () => {
  it("start read-only in every workflow, so a job asks for what it writes", () => {
    for (const { file, fields } of workflows) {
      expect(fields.permissions, file).toEqual({ contents: "read" });
    }
  });

  it("see the jobs that run project code, and the ones that write", () => {
    expect(idsOf(jobs.filter(runsProjectCode))).toEqual(
      expect.arrayContaining([
        "ci.yml check",
        "ci.yml image",
        "agent-implement.yml implement",
        "architecture-review.yml review",
      ]),
    );
    expect(idsOf(jobs.filter(canWrite))).toEqual(
      expect.arrayContaining(["ci.yml publish", "agent-implement.yml pull-request"]),
    );
  });

  it("never let a job that runs project code write", () => {
    expect(idsOf(jobs.filter((job) => runsProjectCode(job) && canWrite(job)))).toEqual([]);
  });

  it("keep secrets that can push or deploy away from project code", () => {
    // What a build or Claude needs itself. Any other secret belongs in a job of its own.
    const allowed = new Set(["CLAUDE_CODE_OAUTH_TOKEN", "SENTRY_AUTH_TOKEN", "VITE_SENTRY_DSN"]);
    const exposed = jobs.filter(runsProjectCode).flatMap((job) =>
      secretsOf(job)
        .filter((secret) => !allowed.has(secret))
        .map((secret) => `${job.id}: ${secret}`),
    );
    expect(exposed).toEqual([]);
  });

  it("leave no token behind in a checkout", () => {
    const kept = jobs.filter(({ steps }) =>
      steps.some(
        (step) =>
          text(step.uses).startsWith("actions/checkout@") &&
          record(step.with)["persist-credentials"] !== false,
      ),
    );
    expect(idsOf(kept)).toEqual([]);
  });
});

describe("CI's required check", () => {
  const ci = record(workflows.find(({ file }) => file === "ci.yml")?.fields.jobs);
  const passed = record(ci.passed);

  it("waits for every job a pull request runs", () => {
    const expected = Object.entries(ci)
      .filter(([name, job]) => name !== "passed" && !onlyOnMain(record(job)))
      .map(([name]) => name);
    expect(names(passed.needs).toSorted()).toEqual(expected.toSorted());
  });

  it("reports even when a job failed, since GitHub counts a skipped check as passed", () => {
    expect(passed.if).toBe("always()");
  });

  it("holds back the deploy", () => {
    expect(names(record(ci.deploy).needs)).toContain("passed");
  });
});
