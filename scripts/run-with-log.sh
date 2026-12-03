#!/usr/bin/env bash
# Runs a command while teeing its output to a timestamped log file with ANSI
# escape codes stripped, updating a `<name>-latest.log` symlink, and pruning
# logs older than 24 hours.
#
# Usage: scripts/run-with-log.sh <name> <command> [args...]
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <name> <command> [args...]" >&2
  exit 2
fi

name="$1"
shift

log_dir="${LOG_DIR:-.data/logs}"
mkdir -p "$log_dir"

# Prune log files for this prefix older than 24 hours
find "$log_dir" -maxdepth 1 -type f -name "${name}-*.log" -mmin +1440 -delete 2>/dev/null || true

timestamp="$(date +%Y%m%d-%H%M%S)"
log_file="${log_dir}/${name}-${timestamp}-$$.log"
latest_link="${log_dir}/${name}-latest.log"

: > "$log_file"
ln -sfn "$(basename "$log_file")" "$latest_link"

echo "Logging to ${log_file} (latest: ${latest_link})" >&2

# Keep colored output in the terminal when stdout is a TTY (unless overridden)
if [[ -t 1 && -z "${FORCE_COLOR+x}" && -z "${NO_COLOR+x}" ]]; then
  export FORCE_COLOR=1
fi

fifo="$(mktemp -u "${TMPDIR:-/tmp}/run-with-log.XXXXXX")"
mkfifo "$fifo"

cleanup() {
  rm -f "$fifo"
}
trap cleanup EXIT

# Strip ANSI CSI/OSC sequences and carriage returns in the log file, flushing every line
perl -pe '$|=1; s/\e\[[0-9;?]*[ -\/]*[@-~]//g; s/\e\][^\a\e]*(?:\a|\e\\)//g; s/\r//g' < "$fifo" >> "$log_file" &
logger_pid=$!

status=0
"$@" 2>&1 | tee "$fifo" || status=${PIPESTATUS[0]}

wait "$logger_pid" 2>/dev/null || true
exit "$status"
