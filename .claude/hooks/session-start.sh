#!/bin/bash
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

if command -v pg_isready >/dev/null && ! pg_isready --quiet; then
  service postgresql start >/dev/null
fi
