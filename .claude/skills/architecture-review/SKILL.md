---
name: architecture-review
description: Unattended architecture review. Picks one fresh deepening opportunity and writes it up as a proposal issue. Run each weekday by .github/workflows/architecture-review.yml.
disable-model-invocation: true
---

This runs unattended in CI: nobody answers a question. Make every call yourself, pick one deepening, write it up, and end with the structured output the workflow turns into an issue labelled `source:architecture-review`. Read only: the proposal is your whole product. The workflow has another agent build it straight away, and a person first looks at the pull request, so the proposal has to stand without a correction.

Call the Skill tool with "codebase-design" for the architecture vocabulary (**module**, **interface**, **depth**, **seam**, **adapter**, **leverage**, **locality**, the deletion test) and use those terms exactly. Domain words come from `GLOSSARY.md`.

## 1. Read prior proposals

`$PRIOR_PROPOSALS` names a JSON file of every earlier proposal: title, body, state, and the comments of people with write access. Outside CI, list them with `gh issue list --label source:architecture-review --state all --limit 200 --json number,title,body,state,comments`.

Note which modules each one touched, what friction it addressed, and whether it is open, done, or closed as not planned. All of them count as already proposed. A reason given when one was closed is binding: nothing matching that reasoning comes back.

Done when you can name, for each prior proposal, its modules and its friction.

## 2. Explore

Read `GLOSSARY.md`, `ARCHITECTURE.md`, `CODING_STANDARDS.md` and the ADRs in `docs/adr/`. ADRs are binding: candidates work within them.

Walk `git log --oneline` back a few hundred commits for hot spots, the files and areas that keep changing, and weigh those first: deepening pays off where change keeps happening. Then use the Agent tool with `subagent_type=Explore` to walk those areas and note friction:

- understanding one concept means bouncing between many small modules
- **shallow** modules, whose interface is nearly as complex as their implementation
- pure functions extracted for testability while the bugs live in how they're called (no **locality**)
- modules leaking across their **seams**
- code that is untested, or hard to test through its current interface

Apply the deletion test to every suspected shallow module.

## 3. Pick one

Generate 3 to 5 candidates. Drop duplicates: a candidate is a duplicate if it touches substantially the same modules as a prior proposal, or addresses the same friction from another angle. When in doubt, it is a duplicate.

Rank the rest on leverage, locality gained, how much cleaner the tests through the deepened interface get, and cost-to-value. The winner is built in one session and lands as one reviewable pull request that keeps behaviour identical, so a small deepening that unlocks a lot beats a sprawling rewrite.

If every candidate is a duplicate, report `skipped`.

## 4. Report

End with the structured output:

- `status`: `proposed` or `skipped`
- `title` (proposed): short and imperative, under 80 characters, e.g. `Deepen the chore schedule module`
- `body` (proposed): the proposal in markdown. It is the spec the implementing agent builds from and the reviewer checks the PR against, so name real files and modules. Sections in this order:
  - **Architecture review**: Files, Problem, Solution, Benefits (in terms of locality and leverage, and how tests improve), a fenced `mermaid` before/after diagram of the shallow-to-deep change, and Recommendation strength (`Strong`, `Worth exploring` or `Speculative`)
  - **Implementation decisions**: the deepened module's interface, what moves behind it, what gets deleted, and the calls a grilling session would have settled
  - **Testing decisions**: which tests move onto the deepened interface and what they cover
  - **Out of scope**
  - **Other candidates**: one line each, with the prior proposal it duplicated where that was the reason. Stale docs you noticed go here too.
- `oneLineSummary` (proposed): one sentence for the workflow run summary
- `candidatesConsidered` (proposed): one line per candidate
- `reason` (skipped): which candidates you considered and which prior proposals blocked them
