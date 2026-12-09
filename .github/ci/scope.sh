#!/usr/bin/env bash
# Decides what a CI run has to check, from the files a pull request changes. Writes to
# $GITHUB_OUTPUT:
#   app=true        when anything but docs changed: the tests, browser checks and image run
#   workflows=true  when a workflow changed (pull request or push): actionlint runs
# Pushes (main) always run the app checks: deploy needs every job, and a skipped docs-only run would
# leave an earlier commit on main undeployed (see the deploy job's head check).
# Needs the checkout's merge commit and its first parent (fetch-depth: 2).
set -euo pipefail

# A pull request's merge commit against its base, or a push against the commit before it (main is
# squash-merged, so one parent)
changed=$(git diff --name-only HEAD^1 HEAD)
echo "Changed files:"
sed 's/^/  /' <<< "$changed"

# grep without -q reads all input, so pipefail can't see a SIGPIPE as "no match"
if printf '%s\n' "$changed" | grep -E '^\.github/(workflows|actions|ci)/' > /dev/null; then
  echo "workflows=true" >> "$GITHUB_OUTPUT"
else
  echo "workflows=false" >> "$GITHUB_OUTPUT"
fi

if [ "${GITHUB_EVENT_NAME:-}" != "pull_request" ]; then
  echo "app=true" >> "$GITHUB_OUTPUT"
  exit 0
fi

# Files that can't change what the app does or how it's tested: prose, editor and agent config,
# and the workflows other than this one. Format, lint and the repo invariants still check them.
no_app_effect='(^|/)[^/]*\.md$|^docs/|^LICENSE$|^\.claude/|^\.github/(dependabot\.yml|pull_request_template\.md)$|^\.github/workflows/(agent-implement|architecture-review)\.yml$'

if printf '%s\n' "$changed" | grep -Ev "$no_app_effect" > /dev/null; then
  echo "app=true" >> "$GITHUB_OUTPUT"
else
  echo "Only docs changed: skipping the tests, browser checks and image." | tee -a "$GITHUB_STEP_SUMMARY"
  echo "app=false" >> "$GITHUB_OUTPUT"
fi

