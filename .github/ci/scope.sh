#!/usr/bin/env bash
set -euo pipefail

changed=$(git diff --name-only HEAD^1 HEAD)
echo "Changed files:"
sed 's/^/  /' <<< "$changed"

if printf '%s\n' "$changed" | grep -E '^\.github/(workflows|actions|ci)/' > /dev/null; then
  echo "workflows=true" >> "$GITHUB_OUTPUT"
else
  echo "workflows=false" >> "$GITHUB_OUTPUT"
fi

if [ "${GITHUB_EVENT_NAME:-}" != "pull_request" ]; then
  echo "app=true" >> "$GITHUB_OUTPUT"
  exit 0
fi

no_app_effect='(^|/)[^/]*\.md$|^docs/|^LICENSE$|^\.claude/|^\.github/(dependabot\.yml|pull_request_template\.md)$|^\.github/workflows/(agent-implement|architecture-review)\.yml$'

if printf '%s\n' "$changed" | grep -Ev "$no_app_effect" > /dev/null; then
  echo "app=true" >> "$GITHUB_OUTPUT"
else
  echo "Only docs changed: skipping the tests, browser checks and image." | tee -a "$GITHUB_STEP_SUMMARY"
  echo "app=false" >> "$GITHUB_OUTPUT"
fi

