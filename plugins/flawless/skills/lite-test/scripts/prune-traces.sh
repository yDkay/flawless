#!/bin/sh
# Generated from shared/scripts/prune-traces.sh by tools/sync.mjs. Edit the source, not this copy.
# Prune the traces of one run folder under ~/qa/<project>/tickets/<TICKET>/runs/
# (a run-<sha> or retest-<sha> folder, or any other run folder a QA skill writes).
#
#   prune-traces.sh <folder> <name>...        keep those traces, delete the rest
#   prune-traces.sh <folder> --all            delete every trace (the round is closed)
#   prune-traces.sh --dry-run <folder> ...    print what would go, delete nothing
#
# The folder's real path (links followed) must be inside the QA home, $QA_HOME
# when set, else ~/qa, as qa-config.mjs finds it; so must the real path of its
# `traces` and `.playwright-cli/traces`. Any other folder is refused with one
# line and exit 2, nothing deleted.
# --dry-run counts wherever it stands. Any other argument that starts with a
# dash, and --all beside trace names, is a usage error: nothing is deleted.
#
# A trace name is the file name in `traces/<name>.zip`, the one the run
# record's Trace lines carry (for example `item-3`, `audit-item-17`,
# `item-defect-2`). Every traced item leaves one self-contained zip in the
# folder's `traces/` (the stop line of the browser instructions writes it).
# A name keeps the zip the disk finds under it, however the disk spells it.
# When there is none, a zip whose name differs only by letter case is kept,
# with a line on stderr.
# A name with no zip (never traced) is reported and skipped, never a reason
# to stop, unless no name has one: then nothing is deleted and it exits 2
# (a misspelled list must not empty the folder, and a folder whose traces
# sit only in `.playwright-cli/traces/` keeps them). The browsers also keep
# a working copy of the network bodies they traced in
# `.playwright-cli/traces/`, which no written zip needs, and a folder traced
# with the CLI's own tracing-start has its traces only there: keeping one of
# those needs its zip written first, or --all to let them go.
# Keeping a trace keeps its zip; the other zips and all of
# `.playwright-cli/traces/` are deleted. Run it only once no browser of the
# folder will trace again: a browser that traces after
# `.playwright-cli/traces/` is gone writes zips that lack the bodies it had
# stored there. Scripts, the run record, screenshots, and the rest of
# `.playwright-cli/` are never touched.
set -eu

usage() { grep '^#   prune-traces.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# The real path of a folder that exists, links followed; empty when it cannot be read.
real() { (cd -P -- "$1" 2>/dev/null && pwd -P) || true; }
qa_home() {
  h=${QA_HOME:-~/qa}
  case "$h" in "~") h=$HOME ;; "~/"*) h="$HOME/${h#"~/"}" ;; esac
  real "$h"
}
# Exit 2 unless the folder $1 (which exists) sits inside the QA home.
inside_home() {
  home=$(qa_home)
  r=$(real "$1")
  if [ -z "$home" ]; then echo "refused: the QA home (${QA_HOME:-~/qa}) does not exist, so $1 is not inside it. Nothing deleted." >&2; exit 2; fi
  case "$r/" in
    "$home"/?*/) ;;
    *) echo "refused: $1 is not inside the QA home $home (its real path is ${r:-unreadable}). Nothing deleted." >&2; exit 2 ;;
  esac
}



# --dry-run may stand anywhere: take it out and keep the other arguments in order.
dry=0
n=$#
while [ "$n" -gt 0 ]; do
  a=$1; shift; n=$((n - 1))
  if [ "$a" = "--dry-run" ]; then dry=1; else set -- "$@" "$a"; fi
done
folder=${1:-}
[ -n "$folder" ] || usage
shift
case "$folder" in -*) usage ;; esac
all=0
if [ "${1:-}" = "--all" ]; then
  all=1; shift
  [ $# -eq 0 ] || { echo "--all deletes every trace: give it alone, or give the names to keep" >&2; exit 2; }
fi
for name in "$@"; do
  case "$name" in -*) echo "not a trace name: $name" >&2; usage ;; esac
done
zips="$folder/traces"
raw="$folder/.playwright-cli/traces"
if [ -d "$folder" ]; then inside_home "$folder"; fi
[ -d "$zips" ] || [ -d "$raw" ] || { echo "no traces under $folder"; exit 0; }
if [ -d "$zips" ]; then inside_home "$zips"; fi
if [ -d "$raw" ]; then inside_home "$raw"; fi

size() { du -sk "$zips" "$raw" 2>/dev/null | awk '{ s += $1 } END { print s + 0 }'; }
before=$(size)
say() { if [ "$dry" = 1 ]; then echo "would delete: $1"; else echo "deleted: $1"; fi; }
zap() { if [ "$dry" = 1 ]; then say "$1"; else rm -rf "$1" && say "$1"; fi; }

if [ "$all" = 1 ]; then
  if [ -d "$zips" ]; then zap "$zips"; fi
else
  [ $# -gt 0 ] || { echo "give the trace names to keep, or --all" >&2; exit 2; }
  keep_list=$(mktemp)
  # Each name is asked of the disk, which may hold the zip under another spelling it reads as the same one
  # (another letter case, another form of an accent): the spelling on the disk goes in the list. On a disk
  # that tells ITEM-1 from item-1, such a name is far likelier a slip than a trace that never was.
  lower() { printf '%s\n' "$1" | LC_ALL=C tr '[:upper:]' '[:lower:]'; }
  for name in "$@"; do
    name=${name##*/}
    case "$name" in *.[zZ][iI][pP]) name=${name%.*} ;; esac
    found=0
    for f in "$zips"/*.zip; do
      [ -f "$f" ] && [ "$f" -ef "$zips/$name.zip" ] || continue
      basename "$f" .zip >> "$keep_list"; found=1
    done
    [ "$found" = 0 ] || continue
    for f in "$zips"/*.zip; do
      [ -f "$f" ] && [ "$(lower "$(basename "$f" .zip)")" = "$(lower "$name")" ] || continue
      basename "$f" .zip >> "$keep_list"; found=1
      echo "no $name.zip under $zips: kept $(basename "$f"), the same name but for its letter case" >&2
    done
    [ "$found" = 1 ] || echo "no $name.zip under $zips, skipped (never traced)" >&2
  done
  # Names given but none found is a mistake in the names (another spelling than the Trace lines),
  # or a folder whose traces are only in .playwright-cli/traces/, never a request to delete every
  # trace: stop with nothing deleted.
  if [ ! -s "$keep_list" ]; then
    rm -f "$keep_list"
    if ls "$zips"/*.zip >/dev/null 2>&1; then
      echo "none of the names to keep has a zip under $zips: nothing deleted. Give the names the run record's Trace lines carry, or --all" >&2
    else
      echo "no zips under $zips: this folder's traces are only in $raw, and keeping one needs its zip. Nothing deleted. Write the zips first, or give --all to delete them" >&2
    fi
    exit 2
  fi
  # the other items' zips
  for f in "$zips"/*.zip; do
    [ -e "$f" ] || continue
    name=$(basename "$f" .zip)
    grep -qxF -e "$name" "$keep_list" || zap "$f"
  done
  rm -f "$keep_list"
fi
# the browsers' working copy (and any trace kept only there)
if [ -d "$raw" ]; then zap "$raw"; fi

after=$(size)
human() { if [ "$1" -lt 1024 ]; then echo "$1 KB"; else echo "$(($1 / 1024)) MB"; fi; }
echo "traces: $(human "$before") before, $(human "$after") after$([ "$dry" = 1 ] && echo ' (dry run, nothing deleted)')"
