#!/usr/bin/env bash
# Generated from shared/scripts/change-history.sh by tools/sync.mjs. Edit the source, not this copy.
# change-history.sh: git history signals per changed file, for the
# blast-radius inventory of a QA digest.
#
# Usage: change-history.sh <base-ref> [file ...]
#        change-history.sh --self-test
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
# shown as "<new> (renamed from <old>)", so its history is not lost. File names
# are read NUL-delimited and unquoted (an accent, a quote, a tab or a backslash
# in a name stays as it is); a name holding a newline cannot be a line of the
# list, so it is left out.
#
# Columns (from large-scale test selection practice and the just-in-time
# defect prediction literature):
#   c14 / c56   commits touching the file in the 14 / 56 days before the base commit
#   authors90   distinct authors in the 90 days before it (3 or more is a risk signal)
#   fixes180    commits in the 180 days before it whose message says fix, bug, or revert
#   last        days from the file's last change on the base to the base commit
#   new         the file does not exist on the base (no history to read)
set -u

# A branch that edits files whose names git would quote (an accent, a quote, a
# backslash, a tab) and renames one: each row names the file as it is, the
# renamed one is read under its old path, and no file is its own co-change.
self_test() {
  tmp=$(mktemp -d) || exit 2
  trap 'rm -rf "$tmp"' EXIT
  export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_CONFIG_NOSYSTEM=1 GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.test
  : > "$GIT_CONFIG_GLOBAL"
  tab=$(printf '\t')
  r="$tmp/repo"
  git init -q -b main "$r" && mkdir -p "$r/src/páginas" || exit 2
  for f in 'src/páginas/x.js' 'src/q"t".js' 'src/back\slash.js' "src/ta${tab}b.js" 'src/old"r".js'; do printf 'one\ntwo\nthree\nfour\nfive\n' > "$r/$f"; done
  git -C "$r" add . && git -C "$r" commit -qm 'fix the base' || exit 2
  b=$(git -C "$r" rev-parse HEAD)
  for f in 'src/páginas/x.js' 'src/q"t".js' 'src/back\slash.js' "src/ta${tab}b.js"; do echo more >> "$r/$f"; done
  git -C "$r" mv 'src/old"r".js' 'src/new"r".js' && git -C "$r" add . && git -C "$r" commit -qm change || exit 2
  out=$(cd "$r" && bash "$self" "$b") || { echo "FAIL the script exited non-zero"; exit 1; }
  failed=0
  check() { if printf '%s\n' "$out" | grep -qxF -- "$2"; then echo "ok   $1"; else echo "FAIL $1: no line $2"; failed=1; fi; }
  check 'a name with an accent' '| src/páginas/x.js | no | 1 | 1 | 1 | 1 | 0d |'
  check 'a name with a quote' '| src/q"t".js | no | 1 | 1 | 1 | 1 | 0d |'
  check 'a name with a backslash' '| src/back\slash.js | no | 1 | 1 | 1 | 1 | 0d |'
  check 'a name with a tab' "| src/ta${tab}b.js | no | 1 | 1 | 1 | 1 | 0d |"
  check 'a renamed file with a quote, read under its old path' '| src/new"r".js (renamed from src/old"r".js) | no | 1 | 1 | 1 | 1 | 0d |'
  check 'a co-change named as it is' '  - src/q"t".js (1)'
  if printf '%s\n' "$out" | grep -q '^  - "'; then echo 'FAIL a co-change name in C quotes'; failed=1; else echo 'ok   no co-change name in C quotes'; fi
  [ "$failed" = 0 ] && echo 'all passed' || echo 'failed'
  exit "$failed"
}
case "$0" in /*) self="$0" ;; *) self="$PWD/$0" ;; esac
[ "${1:-}" = --self-test ] && self_test

base="${1:-}"
if [ -z "$base" ]; then
  echo "usage: change-history.sh <base-ref> [file ...]" >&2
  exit 2
fi
shift || true
root=$(git rev-parse --show-toplevel 2>/dev/null)
[ -n "$root" ] || { echo "not in a git repository (run it from inside the checkout)" >&2; exit 2; }
cd "$root" || exit 2
# every git call reads and prints paths as they are, never in C quotes
git() { command git -c core.quotePath=false "$@"; }
# NUL-delimited names in, one per line out; a name holding a newline is left out
lines_z() { while IFS= read -r -d '' f; do case "$f" in *$'\n'*) ;; *) printf '%s\n' "$f" ;; esac; done; }
git rev-parse --verify --quiet "$base" >/dev/null || { echo "unknown ref: $base" >&2; exit 2; }

GENERATED='(^|/)(pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?|Gemfile\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|go\.sum|composer\.lock|mix\.lock|Podfile\.lock)$|__snapshots__/|\.snap$|(^|/)(dist|build|coverage|generated|vendor)/'

if [ "$#" -gt 0 ]; then
  files="$(printf '%s\n' "$@")"
else
  files="$(git diff -z --name-only -M "$base...HEAD" | lines_z | grep -vE "$GENERATED")"
fi
[ -n "$files" ] || { echo "no changed files against $base"; exit 0; }

# "<new> US <old>" per file the branch renamed (US, the unit separator, is in no
# real name; a tab may be): its history on the base is under the old path
US=$'\037'
renames=$(git diff -z --name-status -M --diff-filter=R "$base...HEAD" | while IFS= read -r -d '' st && IFS= read -r -d '' old && IFS= read -r -d '' new; do
  case "$old$new" in (*$'\n'*) ;; (*) printf '%s%s%s\n' "$new" "$US" "$old" ;; esac
done)
old_of() { printf '%s\n' "$renames" | F="$1" awk -F"$US" '$1 == ENVIRON["F"] && !hit { print $2; hit = 1 }'; }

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
  git log -z -n 30 --full-diff --name-only --format= "$base" -- "$at" | lines_z \
    | grep -v -x -F -e "$f" -e "$at" | grep -v '^$' \
    | grep -vE "$GENERATED" \
    | sort | uniq -c | sort -rn | head -5 \
    | awk '{c=$1; sub(/^ *[0-9]+ /, ""); printf "  - %s (%s)\n", $0, c}'
done
