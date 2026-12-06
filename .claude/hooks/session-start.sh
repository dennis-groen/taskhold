#!/bin/bash
# SessionStart hook for cloud sessions. The environment's setup script installs Node 26 in
# /opt/node26 and exports it from /etc/profile.d, but the agent's shell is not a login shell and
# never reads that file, so sessions ran Node 22. This puts Node 26 and Chromium in every command's
# environment instead, and starts Postgres if it isn't running.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ] || [ -z "${CLAUDE_ENV_FILE:-}" ]; then
  exit 0
fi

if [ -x /opt/node26/bin/node ]; then
  echo 'export PATH="/opt/node26/bin:$PATH"' >> "$CLAUDE_ENV_FILE"
else
  echo "Node 26 is missing from /opt/node26: the environment's setup script didn't install it" >&2
fi

if [ -x /opt/pw-browsers/chromium ]; then
  echo 'export CHROMIUM_PATH=/opt/pw-browsers/chromium' >> "$CLAUDE_ENV_FILE"
fi

# The setup script starts Postgres when the container is built, not when a session resumes in it
if command -v pg_isready >/dev/null && ! pg_isready --quiet; then
  service postgresql start >/dev/null
fi
