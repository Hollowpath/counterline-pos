#!/bin/sh
# Installs the Maven distribution the wrapper needs. Run from backend/, before ./mvnw. It is silent
# when it succeeds, and downloads nothing if Maven is already installed.
#
# The wrapper does the downloading and the checksum check, and itself tries a download three times,
# 1s and 2s apart. That rides out a blip, not a rate limit: if the server is still refusing or failing
# the request after that, this waits and runs the wrapper once more, so six requests at most. Anything
# else (a 404, a certificate, checksum or archive error) fails at once.
set -u

delay=${MAVEN_FETCH_RETRY_DELAY:-30}
log=$(mktemp) || exit 1
trap 'rm -f "$log"' EXIT

if sh ./mvnw --version >"$log" 2>&1; then
  exit 0
fi
cat "$log" >&2

# The status in the wrapper's final error, not in the "Warning:" lines of its own retries.
status=$(sed -n 's/^Error: Failed to download .*: HTTP \([0-9][0-9][0-9]\) .*/\1/p' "$log")
case "$status" in
408 | 425 | 429 | 5??) ;;
*) exit 1 ;;
esac

echo "Maven download failed (HTTP $status); trying once more in ${delay}s." >&2
sleep "$delay"
sh ./mvnw --version >/dev/null
