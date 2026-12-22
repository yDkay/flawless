#!/bin/sh
# Make a run folder of this run's own, and print its path.
#
#   new-folder.sh <folder> <mark> [<start time> [<time> ...]]
# sync: leave out from here
#   new-folder.sh --self-test
# sync: leave out to here
#
# <folder> is the name a first run takes (.../runs/lite-4f9c2e1). When anything
# is there already, the run takes the first free one of <folder><mark>2,
# <folder><mark>3 and so on (<mark> is -r or -). Node's mkdirSync makes the
# folder or fails, in one step, so two runs that start together never get the
# same one. The mkdir command is not used for that: the one of Ubuntu 26.04 (the
# Rust coreutils) looks first and then makes, and calls a folder that another
# run made in between a success, so both runs take it.
# An earlier run's folder is never reused, not even one that looks abandoned:
# nothing in it tells a run that ended, or whose session died, from one that
# waits for its user.
#
# The folder gets an agents/ folder and, when the times are given, `started`
# (the start time) and `pauses` (the other times, one per line). Only the path
# is printed. Exit 0; 1 when the folder cannot be made, 2 on a usage error.
set -u

usage() { grep '^#   new-folder.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# sync: leave out from here
self_test() {
  t=$(mktemp -d) || exit 2
  t=$(cd "$t" && pwd -P)
  fail=0
  is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (got $2, want $3)"; fail=1; fi; }
  f="$t/a ticket/runs/lite-1a2b3c4"
  is 'the first run takes the plain name, its missing parents made' "$(sh "$0" "$f" -r 100)" "$f"
  is '   with agents/ and its start time, and no pauses' "$(ls "$f" | tr '\n' ' ')$(cat "$f/started")" 'agents started 100'
  is 'a second one takes -r2, though the first holds nothing yet' "$(sh "$0" "$f" -r 200 150 160)" "$f-r2"
  is "   with its own pauses" "$(tr '\n' ' ' < "$f-r2/pauses")" '150 160 '
  is "   and the first one's start time stays" "$(cat "$f/started")" 100
  rm -r "$f"; : > "$f"
  is 'a file in the way counts as taken' "$(sh "$0" "$f" -r 300)" "$f-r3"
  ln -s "$t/nowhere" "$t/run-1"
  is 'and so does a link to nowhere; no times, no started' "$(sh "$0" "$t/run-1" -)$(ls "$t/run-1-2")" "$t/run-1-2agents"
  n=0; while [ $n -lt 12 ]; do n=$((n + 1)); sh "$0" "$t/many" - "$n" >> "$t/got" & done; wait
  is 'a slash at the end is no part of the name' "$(sh "$0" "$f/" -r)" "$f-r4"
  is 'twelve runs at once get twelve folders' "$(sort -u "$t/got" | wc -l | tr -d ' ')" 12
  is '   each with one start time of its own' "$(cat "$t"/many*/started | sort -n | tr '\n' ' ')" '1 2 3 4 5 6 7 8 9 10 11 12 '
  # A mkdir command that looks, waits and calls a folder made in between a success, as on Ubuntu 26.04.
  mkdir "$t/bin"; real=$(command -v mkdir)
  printf '#!/bin/sh\n[ "$1" != -p ] || exec "%s" "$@"\n[ ! -e "$1" ] || exit 1\nsleep 1\n"%s" "$1" 2>/dev/null || [ -d "$1" ]\n' "$real" "$real" > "$t/bin/mkdir"; chmod +x "$t/bin/mkdir"
  n=0; while [ $n -lt 4 ]; do n=$((n + 1)); PATH="$t/bin:$PATH" sh "$0" "$t/loose" - "$n" >> "$t/got-loose" & done; wait
  is 'four at once get four folders where the mkdir command is not one step' "$(sort -u "$t/got-loose" | wc -l | tr -d ' ')" 4
  if [ "$(id -u)" != 0 ]; then
    mkdir "$t/shut"; chmod 555 "$t/shut"
    said=$(sh "$0" "$t/shut/run" - 2>/dev/null); is 'a folder that cannot be made is exit 1 at once' "$?$said" 1
    chmod 755 "$t/shut"
  fi
  sh "$0" "$t/x" -r soon 2>/dev/null; is 'a time that is no number is a usage error' "$?$(ls -d "$t/x" 2>/dev/null)" 2
  sh "$0" "$t/x" 2>/dev/null; is 'no mark is a usage error' $? 2
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}
# sync: leave out to here

# sync: leave out from here
[ "${1:-}" = --self-test ] && self_test
# sync: leave out to here
[ $# -ge 2 ] && [ -n "$1" ] || usage
folder=${1%/} mark=$2
case "$mark" in -|-r) ;; *) usage;; esac
shift 2
for x in "$@"; do case "$x" in ''|*[!0-9]*) usage;; esac; done

mkdir -p "$(dirname "$folder")" || exit 1
at=$folder n=1
until said=$(node -e 'try { require("fs").mkdirSync(process.argv[1]) } catch (e) { console.error(e.message); process.exit(1) }' -- "$at" 2>&1); do
  # Taken (a link to nowhere too): the next name. Anything else fails for every name.
  [ -e "$at" ] || [ -L "$at" ] || { printf 'new-folder: %s\n' "$said" >&2; exit 1; }
  n=$((n + 1)); at=$folder$mark$n
done
mkdir "$at/agents" || exit 1
if [ $# -gt 0 ]; then
  printf '%s\n' "$1" > "$at/started" || exit 1
  shift
  [ $# -eq 0 ] || printf '%s\n' "$@" > "$at/pauses" || exit 1
fi
printf '%s\n' "$at"
