#!/usr/bin/env bash
set -euo pipefail

log="${RUNNER_TEMP:-/tmp}/postgres.log"
case "${1:-}" in
  start)
    docker run --detach --name postgres --publish 5432:5432 \
      --env POSTGRES_USER=taskhold --env POSTGRES_PASSWORD=taskhold --env POSTGRES_DB=taskhold \
      postgres:18-alpine > "$log" 2>&1 < /dev/null &
    ;;
  wait)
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
