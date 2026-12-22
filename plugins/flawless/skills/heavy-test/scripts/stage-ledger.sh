#!/bin/sh
# Generated from shared/scripts/stage-ledger.sh by tools/sync.mjs. Edit the source, not this copy.
# Append one line per stage to a run's stage ledger, <run folder>/stages.tsv, so each stage's
# cost can be set against what it changed.
#
#   stage-ledger.sh <run folder> <step> <stage> <agents> <minutes> <cost> <created> <severity moved> <attribution moved> <dropped>
#
# <step> is 1 to 4, the step the stage belongs to (the orchestrator writes a stack repair under the
# step in progress; 0 is for anything outside a step). <stage> is one word
# from the list in the lead brief (inventories, run-groups, reruns, reviewer, ...). <agents> counts
# the subagents the stage sent, re-dispatches included. <minutes> is wall-clock time, whole minutes.
# <cost> is dollars when known, a plain decimal such as 12 or 12.40 (no sign, no $), else "-". The
# last four count the findings the stage created, the severities it moved, the attributions it moved, and
# the findings it dropped. The line also gets the time it was written and a "changed" column: "none" when
# all four counts are 0.
#
# Writes the header first when the file does not exist. Exit 2 on a usage error, with nothing written.
#
set -u

usage() { grep '^#   stage-ledger.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }


[ $# -eq 10 ] || usage
dir=$1 step=$2 stage=$3 agents=$4 minutes=$5 cost=$6 created=$7 sev=$8 blame=$9
shift 9
dropped=$1

[ -d "$dir" ] || { echo "stage-ledger: no run folder at $dir" >&2; exit 2; }
case "$step" in [0-4]) ;; *) usage;; esac
case "$stage" in ''|*[!a-z0-9-]*) echo "stage-ledger: stage must be one lowercase word (a-z, 0-9, -)" >&2; exit 2;; esac
for n in "$agents" "$minutes" "$created" "$sev" "$blame" "$dropped"; do
  case "$n" in ''|*[!0-9]*) echo "stage-ledger: counts and minutes must be whole numbers" >&2; exit 2;; esac
done
# A cost is "-" or a plain decimal, so no value can carry a tab or a line end into the TSV.
if [ "$cost" != - ] && ! printf '%s\n' "$cost" | awk 'NR > 1 || !/^[0-9]+(\.[0-9]+)?$/ { bad = 1 } END { exit bad }'; then
  echo "stage-ledger: cost must be dollars (12 or 12.40) or -" >&2; exit 2
fi

changed=""
[ "$created" -gt 0 ] && changed="${changed}created,"
[ "$sev" -gt 0 ] && changed="${changed}severity moved,"
[ "$blame" -gt 0 ] && changed="${changed}blame moved,"
[ "$dropped" -gt 0 ] && changed="${changed}dropped,"
changed=${changed%,}
[ -n "$changed" ] || changed=none

file="$dir/stages.tsv"
if [ ! -f "$file" ]; then
  printf 'at\tstep\tstage\tagents\tminutes\tcost\tcreated\tseverity_moved\tblame_moved\tdropped\tchanged\n' > "$file"
fi
at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$at" "$step" "$stage" "$agents" "$minutes" "$cost" "$created" "$sev" "$blame" "$dropped" "$changed" >> "$file"
tail -n 1 "$file"
