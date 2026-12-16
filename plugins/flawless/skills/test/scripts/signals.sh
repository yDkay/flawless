#!/usr/bin/env bash
# signals.sh: the mechanical signals /flawless:test reads for one branch.
#
#   signals.sh <base-ref> <head-ref> [<notes.md>]
#   e.g. signals.sh origin/main HEAD ~/qa/shop/notes.md
#        signals.sh origin/main origin/proj-123-checkout-total
#
# Run it from the repo root. Reads only. Works with the bash, git, awk and sed
# of macOS and Linux. Prints four blocks:
#
#   SIZE      the size line and per-file list of diff-size.sh (the same
#             script, so the same numbers, as lite-test)
#   STAKES    the high-stakes folders listed under "## Stakes" in notes.md
#             that the diff touches: the changed files under each with their
#             lines, then the touched folders' share of all changed lines
#             (context only: the judge picks from the hit folders, not the share)
#   FILES     per changed file: its lines, whether the branch adds it (not
#             in the merge base), and fixsubj180: the commits on the merge
#             base in the 180 days before its commit date whose subject line
#             says fix, bug, or revert (the branch's own commits never count);
#             a renamed file is read under its old path and marked
#             "(renamed from <old>)"
#   NEW MIGRATIONS  files the branch adds under a stakes folder whose path
#             says migration
#
# With no notes file, or no "## Stakes" section in it, STAKES says so and the
# other blocks print as usual.
set -euo pipefail

base=${1:-}
head=${2:-}
notes=${3:-}
[ -n "$base" ] && [ -n "$head" ] || { sed -n '4,6p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
git rev-parse --verify -q "$base^{commit}" >/dev/null || { echo "signals.sh: unknown ref $base" >&2; exit 2; }
git rev-parse --verify -q "$head^{commit}" >/dev/null || { echo "signals.sh: unknown ref $head" >&2; exit 2; }

here=$(cd "$(dirname "$0")" && pwd)
# print paths as they are, not quoted and escaped, in every git call below and
# in diff-size.sh (git 2.31 or newer reads this from the environment)
if [ -z "${GIT_CONFIG_COUNT:-}" ]; then
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.quotePath GIT_CONFIG_VALUE_0=false
fi
range="$base...$head"
size_out=$(bash "$here/diff-size.sh" --list "$range")

echo "== SIZE ($range)"
printf '%s\n' "$size_out"

# per-file lines from diff-size's list: "<lines>  <path>"
files_lines=$(printf '%s\n' "$size_out" | awk '/^ *[0-9]+  /{n=$1; sub(/^ *[0-9]+  /, ""); print n "\t" $0}')
total=$(printf '%s\n' "$files_lines" | awk -F'\t' 'NF{s+=$1} END{print s+0}')

echo
echo "== STAKES"
prefixes=""
if [ -z "$notes" ]; then
  echo "- no notes file: no stakes folders listed"
elif [ ! -f "$notes" ]; then
  echo "- no notes file at $notes: no stakes folders listed"
else
  # The "## Stakes" section, up to the next "## " heading. Each entry is a
  # list item (-, *, + or 1.) or a table row, and its folder is the first
  # backticked text on the line that contains a "/" and no space, "@" or "://"
  # (a top-level folder is written with its slash, `migrations/`):
  #   - `src/billing/`: money moves here
  #   - Billing: `src/billing/`
  #   | `src/billing/` | Billing | money moves here |
  # Prints "<folder>\t<the rest of the line, shortened>"; a list item with no
  # such folder is skipped with a warning on stderr.
  prefixes=$(awk '
    { sub(/\r$/, "") }
    /^##[ \t]/ { h = tolower($0); sub(/^##[ \t]+/, "", h); sub(/[ \t]+$/, "", h); insec = (h == "stakes" || h == "stakes:"); next }
    !insec { next }
    /^[ \t]*([-*+]|[0-9]+[.)])[ \t]/ || /^[ \t]*\|/ {
      line = $0; p = ""; pre = ""; rest = ""; scan = line; done = 0
      while (!done && match(scan, /`[^`]+`/)) {
        tok = substr(scan, RSTART + 1, RLENGTH - 2)
        if (tok ~ /\// && tok !~ /[ \t@]/ && tok !~ /:\/\//) {
          p = tok
          pre = substr(line, 1, length(line) - length(scan) + RSTART - 1)
          rest = substr(scan, RSTART + RLENGTH)
          done = 1
        } else scan = substr(scan, RSTART + RLENGTH)
      }
      if (p == "") {
        if (line !~ /^[ \t]*\|/) print "signals.sh: a Stakes line names no folder in backticks, skipped: " line > "/dev/stderr"
        next
      }
      sub(/^[ \t]*([-*+]|[0-9]+[.)])[ \t]*/, "", pre); sub(/[ \t:]+$/, "", pre)
      rest = pre " " rest
      gsub(/\|/, " ", rest); gsub(/`/, "", rest); gsub(/[ \t]+/, " ", rest)
      sub(/^[ :;,.]+/, "", rest); sub(/[ :;,.]+$/, "", rest)
      if (length(rest) > 70) rest = substr(rest, 1, 67) "..."
      sub(/^\.\//, "", p); sub(/^\/+/, "", p); sub(/\/+$/, "", p)
      if (p != "") print p "\t" rest
    }' "$notes")
  if [ -z "$prefixes" ]; then
    echo "- no folders listed under \"## Stakes\" in $notes"
  fi
fi

if [ -n "$prefixes" ]; then
  # entries the judge cannot use as written
  printf '%s\n' "$prefixes" | cut -f1 | awk '/[*?[]/ {print "signals.sh: stakes entry " $0 " has a wildcard; write a plain folder path"}' >&2
  printf '%s\n' "$prefixes" | cut -f1 | awk '/(^|\/)(tests?|__tests__|spec|e2e)(\/|$)/ {print "signals.sh: stakes entry " $0 " is a test folder; tests never belong in Stakes"}' >&2
  # nested entries would count their lines twice
  nested=$(printf '%s\n' "$prefixes" | cut -f1 | awk 'NF{p[NR]=$0} END{for(i in p) for(j in p) if(i!=j && index(p[j], p[i] "/")==1) print p[j] " sits inside " p[i]}')
  [ -z "$nested" ] || printf 'signals.sh: nested stakes entries (lines count twice): %s\n' "$nested" >&2

  stakes_total=0
  hit_any=0
  while IFS=$'\t' read -r prefix note; do
    [ -n "$prefix" ] || continue
    hits=$(printf '%s\n' "$files_lines" | awk -F'\t' -v p="$prefix" 'NF && (index($2, p "/")==1 || $2==p) {print}')
    [ -n "$hits" ] || continue
    hit_any=1
    sum=$(printf '%s\n' "$hits" | awk -F'\t' '{s+=$1} END{print s+0}')
    stakes_total=$((stakes_total + sum))
    if [ -n "$note" ]; then echo "- $prefix ($note): $sum lines"; else echo "- $prefix: $sum lines"; fi
    printf '%s\n' "$hits" | awk -F'\t' '{printf "    %5d  %s\n", $1, $2}'
  done <<< "$prefixes"
  [ "$hit_any" -eq 1 ] || echo "- the diff touches none of the $(printf '%s\n' "$prefixes" | grep -c .) folders listed"
  if [ "$total" -gt 0 ]; then pct=$(( stakes_total * 100 / total )); else pct=0; fi
  echo "stakes folders touched: $stakes_total of $total changed lines ($pct%); the judge counts only the folders it finds hit"
fi

echo
files=$(printf '%s\n' "$files_lines" | cut -f2 | sed '/^$/d')
if [ -z "$files" ]; then
  echo "== FILES"
  echo "no source files"
else
  # The history is read on the merge base, in the 180 days before its commit date, as
  # change-history.sh reads it: a base tip that already holds the branch (a squash-merged PR)
  # would count the branch's own commits, and any fix made after it, as fixes on the base.
  mb=$(git merge-base "$base" "$head" 2>/dev/null || true)
  if [ -n "$mb" ]; then
    hist=$mb
    since="--since=@$(( $(git log -1 --format=%ct "$mb") - 180 * 86400 ))"
    echo "== FILES (history on the merge base $(git rev-parse --short "$mb"))"
  else
    hist=$base
    since="--since=180 days ago"
    echo "== FILES (history on $base: it has no merge base with $head)"
  fi
  # diff-size lists a renamed file by its new path; its history and its place on the merge base are
  # under the old one ("<new>\t<old>" per rename)
  renames=$(git diff --name-status -M --diff-filter=R "$range" | awk -F'\t' 'NF >= 3 { print $3 "\t" $2 }')
  echo "  lines  new  fixsubj180  file"
  printf '%s\n' "$files_lines" | while IFS=$'\t' read -r n f; do
    [ -n "$f" ] || continue
    old=$(printf '%s\n' "$renames" | awk -F'\t' -v f="$f" '$1 == f && !hit { print $2; hit = 1 }')
    at=${old:-$f}
    new=no
    if [ -z "$mb" ] || ! git cat-file -e "$mb:$at" 2>/dev/null; then new=yes; fi
    fx=$(git log "$since" --format=%s "$hist" -- "$at" | grep -ciwE 'fix(es|ed|ing)?|bugs?|bugfix|hotfix|revert(s|ed|ing)?' || true)
    printf '  %5d  %-3s  %10d  %s%s\n' "$n" "$new" "$fx" "$f" "${old:+ (renamed from $old)}"
  done
fi

echo
echo "== NEW MIGRATIONS"
mig_prefixes=$(printf '%s\n' "$prefixes" | cut -f1 | grep -i 'migration' || true)
mig=""
if [ -n "$mig_prefixes" ]; then
  added=$(git diff --no-renames --diff-filter=A --name-only "$range")
  while read -r mp; do
    [ -n "$mp" ] || continue
    m=$(printf '%s\n' "$added" | awk -v p="$mp" 'index($0, p "/")==1')
    [ -z "$m" ] || mig="$mig$m"$'\n'
  done <<< "$mig_prefixes"
fi
if [ -n "$mig" ]; then
  printf '%s' "$mig"
elif [ -z "$mig_prefixes" ]; then
  echo "none (no stakes folder says migration)"
else
  echo "none"
fi
