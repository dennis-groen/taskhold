---
name: implement-issue
description: Unattended build of one GitHub issue into a reviewable change. Run by .github/workflows/agent-implement.yml when an issue gets agent:implement or the architecture review files one.
disable-model-invocation: true
---

This runs unattended in CI: nobody answers a question. Build exactly what the issue specifies, prove it with the repo's checks and tests, and end with the structured output the workflow turns into a pull request. The workflow commits, pushes and opens the PR from your working tree.

## 1. Read the issue

`$ISSUE_FILE` names a JSON file with the issue's number, title, body, and the comments of people with write access. Outside CI, read it with `gh issue view <number> --json number,title,body,comments`. Later comments refine the body; where they disagree, the latest comment from a person wins.

Done when you can state what changes, what stays the same, and what is out of scope.

## 2. Load context

Read `GLOSSARY.md`, `ARCHITECTURE.md`, `CODING_STANDARDS.md`, and the ADRs in `docs/adr/` for the areas the issue touches; ADRs are binding. Read the code the issue names and the tests next to it.

## 3. Build it red-green-refactor

Call the Skill tool with "tdd" and work in its loop: one failing test through the interface the issue describes, the code to pass it, repeat, then refactor. For a refactor that keeps behaviour, the existing tests are the safety net: move them onto the new interface rather than deleting coverage.

Follow `AGENTS.md`: its layout, naming, layer rules, "Do not edit" list and the older-apps rule. A `*.table.ts` change means `pnpm db:generate`. Keep the docs true: `GLOSSARY.md` for new domain terms, `docs/features.md` when a feature's rules move, `ARCHITECTURE.md` when a layer or flow it describes changes. Workflow files under `.github/` stay as they are.

Done when every point in the issue's implementation and testing decisions is built.

## 4. Verify

Run `pnpm check` and `pnpm test` (Postgres is up in CI and `TEST_DATABASE_URL` is set). Fix what fails and run both again.

Done when both are green on the final tree. If they can't be made green, or the issue can't be built as written (it contradicts an ADR, it's ambiguous on a point that changes behaviour, it needs a new effect, which only the user can approve), revert everything (`git checkout -- . && git clean -fd`) and report `blocked`.

## 5. Report

End with the structured output:

- `status`: `implemented` or `blocked`
- `title` (implemented): a conventional commit subject under 72 characters, e.g. `refactor(api): deepen the chore schedule module`
- `body` (implemented): the PR description in markdown: what changed and why (linking the issue as `#<number>`), how it was verified, and any point where you departed from the issue and why
- `reason` (blocked): what stopped you, specific enough that a person can fix the issue and add `agent:implement` again
