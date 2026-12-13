#!/usr/bin/env bash
# Measures "time to start the service": runs a start command, then waits until the
# /health URL answers OK, and prints the seconds it took.
#
# Usage: bash measurements/startup-time.sh "<start command>" <health URL>
# Examples are in measurements/MEASURE.md.
CMD="$1"
URL="$2"
[ -n "$CMD" ] && [ -n "$URL" ] || { echo "usage: $0 \"<start command>\" <health-url>"; exit 1; }

start=$(date +%s.%N)
bash -c "$CMD" > /dev/null
until curl -sf -m 2 "$URL" | grep -q '"db":"ok"'; do
  sleep 0.2
  if [ "$(echo "$(date +%s.%N) - $start > 300" | bc)" = 1 ]; then echo "timeout after 300 s"; exit 1; fi
done
end=$(date +%s.%N)
printf 'Service ready after %.1f seconds\n' "$(echo "$end - $start" | bc)"
