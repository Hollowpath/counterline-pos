#!/bin/sh
# Installs the Maven distribution the wrapper needs, making at most three attempts when the download
# fails in transit. Run from backend/, before ./mvnw. It is silent when it succeeds, and downloads
# nothing if Maven is already installed. The wrapper still does the downloading and any checking.
set -u

delay=${MAVEN_FETCH_RETRY_DELAY:-5}
log=$(mktemp) && wgetrc=$(mktemp) || exit 1
trap 'rm -f "$log" "$wgetrc"' EXIT
# One request per attempt: GNU wget would otherwise make up to 20 of its own within each.
printf 'tries = 1\ntimeout = 60\n' >"$wgetrc"

for attempt in 1 2 3; do
  # Verbose, so that a failure says why; the wrapper is otherwise silent about it.
  if WGETRC="$wgetrc" MVNW_VERBOSE=true sh ./mvnw --version >"$log" 2>&1; then
    exit 0
  fi
  cat "$log" >&2

  # Anything but a failed download (a checksum mismatch, a bad archive, no Java) fails as it is.
  grep -q 'Failed to fetch' "$log" || exit 1
  # So does a certificate that does not verify, or a request the server refuses outright:
  # a 4xx other than "timed out" (408), "too early" (425) and "too many requests" (429).
  if grep -qi 'certificate' "$log"; then exit 1; fi
  # The status as GNU wget, BusyBox wget or curl reports it.
  status=$(grep -Eo '(HTTP/[0-9.]+|awaiting response\.\.\.|returned error:) [0-9]{3}' "$log" | tail -n 1 | grep -Eo '[0-9]{3}$')
  case "$status" in
  408 | 425 | 429) ;;
  4??) exit 1 ;;
  esac

  if [ "$attempt" -eq 3 ]; then
    echo "Maven download failed on all 3 attempts." >&2
    exit 1
  fi
  echo "Maven download failed (attempt $attempt of 3${status:+, HTTP $status}); trying again in ${delay}s." >&2
  sleep "$delay"
  delay=$((delay * 3))
done
