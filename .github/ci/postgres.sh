#!/usr/bin/env bash
# Postgres for CI, in two halves so the image pull and start overlap the job's other setup:
#   postgres.sh start   returns at once; the container comes up in the background
#   postgres.sh wait    blocks until it accepts connections over TCP
# A `services:` container would be ready earlier but holds the whole job ~12s before its first step.
set -euo pipefail

log="${RUNNER_TEMP:-/tmp}/postgres.log"
case "${1:-}" in
  start)
    docker run --detach --name postgres --publish 5432:5432 \
      --env POSTGRES_USER=taskhold --env POSTGRES_PASSWORD=taskhold --env POSTGRES_DB=taskhold \
      postgres:18-alpine > "$log" 2>&1 < /dev/null &
    ;;
  wait)
    # Over TCP: while the image initialises it runs a temporary server on the socket only, then
    # restarts, so a socket check can pass too early
    for _ in $(seq 1 60); do
      if docker exec postgres pg_isready --quiet --host 127.0.0.1 --username taskhold --dbname taskhold 2> /dev/null; then
        exit 0
      fi
      sleep 1
    done
    echo "::error::Postgres didn't start within a minute."
    cat "$log"
    docker logs postgres || true
    exit 1
    ;;
  *)
    echo "Usage: postgres.sh start|wait" >&2
    exit 2
    ;;
esac
