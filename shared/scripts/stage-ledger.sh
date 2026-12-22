#!/bin/sh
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
# sync: leave out from here
#   stage-ledger.sh --self-test
# sync: leave out to here
set -u

usage() { grep '^#   stage-ledger.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# sync: leave out from here
self_test() {
  t=$(mktemp -d) || exit 2
  fail=0
  run() { # name, want exit, cost
    name=$1 want=$2 c=$3
    sh "$0" "$t" 1 inventories 1 2 "$c" 0 0 0 0 >/dev/null 2>&1; got=$?
    if [ "$got" = "$want" ]; then echo "ok   $name"; else echo "FAIL $name (exit $got, want $want)"; fail=1; fi
  }
  run 'a dash for an unknown cost is accepted' 0 -
  run 'whole dollars are accepted' 0 12
  run 'dollars and cents are accepted' 0 12.40
  run 'a tab in the cost is refused' 2 "$(printf '1\tforged-column')"
  run 'a newline in the cost is refused' 2 "$(printf '1\nforged-row')"
  run 'digits followed by words are refused' 2 '12abc'
  run 'a negative cost is refused' 2 '-3'
  run 'a dollar sign is refused' 2 '$12'
  run 'a bare point is refused' 2 '12.'
  run 'an empty cost is refused' 2 ''
  cols=$(awk -F '\t' '{ print NF }' "$t/stages.tsv" | sort -u)
  if [ "$cols" = 11 ]; then echo "ok   every line has 11 columns"; else echo "FAIL a line does not have 11 columns ($cols)"; fail=1; fi
  rows=$(wc -l < "$t/stages.tsv" | tr -d ' ')
  if [ "$rows" = 4 ]; then echo "ok   only the accepted lines were written"; else echo "FAIL $rows lines written, want the header and 3"; fail=1; fi
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}
# sync: leave out to here

# sync: leave out from here
[ "${1:-}" = --self-test ] && self_test
# sync: leave out to here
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
