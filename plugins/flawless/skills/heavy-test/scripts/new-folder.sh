#!/bin/sh
# Generated from shared/scripts/new-folder.sh by tools/sync.mjs. Edit the source, not this copy.
# Make a run folder of this run's own, and print its path.
#
#   new-folder.sh <folder> <mark> [<start time> [<time> ...]]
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
