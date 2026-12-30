#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <name> <command> [args...]" >&2
  exit 2
fi

name="$1"
shift

log_dir="${LOG_DIR:-.data/logs}"
mkdir -p "$log_dir"

find "$log_dir" -maxdepth 1 -type f -name "${name}-*.log" -mmin +1440 -delete 2>/dev/null || true

timestamp="$(date +%Y%m%d-%H%M%S)"
log_file="${log_dir}/${name}-${timestamp}-$$.log"
latest_link="${log_dir}/${name}-latest.log"

: > "$log_file"
ln -sfn "$(basename "$log_file")" "$latest_link"

echo "Logging to ${log_file} (latest: ${latest_link})" >&2

if [[ -t 1 && -z "${FORCE_COLOR+x}" && -z "${NO_COLOR+x}" ]]; then
  export FORCE_COLOR=1
fi

fifo="$(mktemp -u "${TMPDIR:-/tmp}/run-with-log.XXXXXX")"
mkfifo "$fifo"

cleanup() {
  rm -f "$fifo"
}
trap cleanup EXIT

perl -pe '$|=1; s/\e\[[0-9;?]*[ -\/]*[@-~]//g; s/\e\][^\a\e]*(?:\a|\e\\)//g; s/\r//g' < "$fifo" >> "$log_file" &
logger_pid=$!

status=0
"$@" 2>&1 | tee "$fifo" || status=${PIPESTATUS[0]}

wait "$logger_pid" 2>/dev/null || true
exit "$status"
