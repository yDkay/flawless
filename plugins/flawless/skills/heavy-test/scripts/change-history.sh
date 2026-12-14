#!/usr/bin/env bash
# Generated from shared/scripts/change-history.sh by tools/sync.mjs. Edit the source, not this copy.
# change-history.sh: git history signals per changed file, for the
# blast-radius inventory of a QA digest.
#
# Usage: change-history.sh <base-ref> [file ...]
#   base-ref  the merge base of the branch and its base,
#             `git merge-base <base ref> HEAD`, with the base ref that
#             base-ref.sh prints (any ref works, but a
#             base branch tip that already holds a merged branch would count
#             the branch's own commits as churn)
#   file ...  optional; default is every file in `git diff --name-only <base-ref>...HEAD`
#             minus generated files (lockfiles, snapshots, dist, build output).
#             Pass the files explicitly when HEAD may already be inside the
#             base (a merged PR), where that diff is empty.
#
# Run it from inside the checkout under test. Reads only. Prints one Markdown
# table plus a co-change block per file. The history is read on <base-ref>,
# so the branch's own commits never count as "churn": the signals describe
# how hot the file was on the base when the branch left it. Every window ends
# at <base-ref>'s commit date, not today, so an old merge base still shows
# the churn it had. A file the branch renamed is read under its old path and
# shown as "<new> (renamed from <old>)", so its history is not lost.
#
# Columns (from large-scale test selection practice and the just-in-time
# defect prediction literature):
#   c14 / c56   commits touching the file in the 14 / 56 days before the base commit
#   authors90   distinct authors in the 90 days before it (3 or more is a risk signal)
#   fixes180    commits in the 180 days before it whose message says fix, bug, or revert
#   last        days from the file's last change on the base to the base commit
#   new         the file does not exist on the base (no history to read)
set -u
base="${1:-}"
if [ -z "$base" ]; then
  echo "usage: change-history.sh <base-ref> [file ...]" >&2
  exit 2
fi
shift || true
root=$(git rev-parse --show-toplevel 2>/dev/null)
[ -n "$root" ] || { echo "not in a git repository (run it from inside the checkout)" >&2; exit 2; }
cd "$root" || exit 2
git rev-parse --verify --quiet "$base" >/dev/null || { echo "unknown ref: $base" >&2; exit 2; }

GENERATED='(^|/)(pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?|Gemfile\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|go\.sum|composer\.lock|mix\.lock|Podfile\.lock)$|__snapshots__/|\.snap$|(^|/)(dist|build|coverage|generated|vendor)/'

if [ "$#" -gt 0 ]; then
  files="$(printf '%s\n' "$@")"
else
  files="$(git diff --name-only -M "$base...HEAD" | grep -vE "$GENERATED")"
fi
[ -n "$files" ] || { echo "no changed files against $base"; exit 0; }

# "<new>\t<old>" per file the branch renamed: its history on the base is under the old path
renames=$(git diff --name-status -M --diff-filter=R "$base...HEAD" | awk -F'\t' 'NF >= 3 { print $3 "\t" $2 }')
old_of() { printf '%s\n' "$renames" | awk -F'\t' -v f="$1" '$1 == f && !hit { print $2; hit = 1 }'; }

# the windows end at the base commit's date (committer time), not today
now=$(git log -1 --format=%ct "$base")
since() { echo "--since=@$((now - $1 * 86400))"; }
echo "| file | new | c14 | c56 | authors90 | fixes180 | last |"
echo "|---|---|---|---|---|---|---|"
printf '%s\n' "$files" | while IFS= read -r f; do
  [ -n "$f" ] || continue
  old=$(old_of "$f")
  at=${old:-$f}
  name="$f${old:+ (renamed from $old)}"
  if ! git cat-file -e "$base:$at" 2>/dev/null; then
    echo "| $name | yes | 0 | 0 | 0 | 0 | never |"
    continue
  fi
  c14=$(git log "$(since 14)" --format=%h "$base" -- "$at" | wc -l | tr -d ' ')
  c56=$(git log "$(since 56)" --format=%h "$base" -- "$at" | wc -l | tr -d ' ')
  a90=$(git log "$(since 90)" --format=%an "$base" -- "$at" | sort -u | wc -l | tr -d ' ')
  fx=$(git log "$(since 180)" -i -E --grep='fix|bug|revert' --format=%h "$base" -- "$at" | wc -l | tr -d ' ')
  ts=$(git log -1 --format=%ct "$base" -- "$at")
  if [ -n "$ts" ]; then last=$(( (now - ts) / 86400 ))d; else last="?"; fi
  echo "| $name | no | $c14 | $c56 | $a90 | $fx | $last |"
done

echo
echo "Co-changed files (top 5 over the last 30 base commits touching each file):"
printf '%s\n' "$files" | while IFS= read -r f; do
  [ -n "$f" ] || continue
  old=$(old_of "$f")
  at=${old:-$f}
  git cat-file -e "$base:$at" 2>/dev/null || continue
  echo
  echo "- $f${old:+ (renamed from $old)}"
  # every file of those commits (--full-diff), not only the one the path limits the log to
  git log -n 30 --full-diff --name-only --format= "$base" -- "$at" \
    | grep -v -x -F -e "$f" -e "$at" | grep -v '^$' \
    | grep -vE "$GENERATED" \
    | sort | uniq -c | sort -rn | head -5 \
    | awk '{c=$1; $1=""; sub(/^ /, ""); printf "  - %s (%s)\n", $0, c}'
done
