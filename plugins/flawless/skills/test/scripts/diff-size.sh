#!/usr/bin/env bash
# Generated from shared/scripts/diff-size.sh by tools/sync.mjs. Edit the source, not this copy.
# diff-size.sh: how big a change is, for the lite-test size line.
#
#   diff-size.sh <range>                                   e.g. <base sha>...HEAD, or <anchor>..HEAD
#   diff-size.sh --list <range>                            also print each counted file with its lines
#   diff-size.sh --commits <anchor> <base-ref> [<head>]    only the branch's own commits since <anchor>
#
# Counts the files and the changed lines (added plus deleted) of
# `git diff --numstat <range>`, leaving out what is not source: lockfiles,
# snapshots, generated and build output, minified files and source maps,
# binaries (numstat shows `-`), media, fonts, and documents by extension, and
# any file Git LFS tracks. Prints one line:
#
#   source files <n>, changed lines <n> (+<a> -<b>); left out <k> files (<why>)
#
# --commits sums `git log --no-merges --numstat <anchor>..<head> ^<base-ref>`
# per file instead (<head> is HEAD unless given, for example the remote head
# before a fast-forward), so a merge from the base branch adds nothing: a
# retest sizes the developer's own commits since the report it is anchored on.
# A file two commits touched is one file, with both commits' lines.
#
# Run it from inside the repo. Reads only. Works with the awk and sed of
# macOS and of common Linux systems.
set -euo pipefail

list=0
commits=0
while :; do
  case "${1:-}" in
    --list) list=1; shift ;;
    --commits) commits=1; shift ;;
    *) break ;;
  esac
done
range=${1:-}
[ -n "$range" ] || { sed -n '4,6p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

skip_re='(^|/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|npm-shrinkwrap\.json|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|pdm\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|mix\.lock|go\.sum|packages\.lock\.json)$|\.snap$|(^|/)(__generated__|generated|dist|build|coverage|\.next|\.nuxt|\.turbo|\.svelte-kit)/|\.generated\.|\.gen\.[jt]sx?$|\.min\.(js|css)$|\.map$|\.(png|jpe?g|gif|webp|avif|ico|svg|bmp|tiff?|pdf|docx?|xlsx?|pptx?|odt|rtf|woff2?|ttf|otf|eot|mp3|mp4|mov|webm|m4v|wav|zip|gz|tgz|tar|7z|traineddata|wasm|node|so|dylib|dll|exe|bin)$'

# numstat writes a rename as "old => new" or "dir/{old => new}/f": every path below is the new one,
# the path the LFS lookup and the skip list need (and the one --list prints)
new_path='
  function new_path(   p, i, pre, post, mid) {
    p = $3; for (i = 4; i <= NF; i++) p = p "\t" $i
    if (p ~ /[{].* => .*[}]/) { pre = p; sub(/[{].*/, "", pre); post = p; sub(/.*[}]/, "", post); mid = p; sub(/.*[{]/, "", mid); sub(/[}].*/, "", mid); sub(/.* => /, "", mid); p = pre mid post; gsub(/\/\//, "/", p) }
    else if (p ~ / => /) { sub(/.* => /, "", p) }
    return p
  }'

if [ "$commits" -eq 1 ]; then
  base=${2:-}
  [ -n "$base" ] || { sed -n '6p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
  head=${3:-HEAD}
  # one numstat line per file (by its new path, so a file renamed in one commit and edited in
  # another is one file): added and deleted summed over the commits; a binary change in any
  # commit keeps the file marked binary
  numstat=$(git -c core.quotePath=false log --no-merges --numstat --format= "$range..$head" "^$base" | awk -F'\t' "$new_path"'
    NF >= 3 {
      p = new_path()
      if (!(p in seen)) { seen[p] = 1; order[++n] = p }
      if ($1 == "-" || $2 == "-") bin[p] = 1; else { a[p] += $1; d[p] += $2 }
    }
    END { for (i = 1; i <= n; i++) { p = order[i]; if (p in bin) print "-\t-\t" p; else print a[p] "\t" d[p] "\t" p } }')
else
  numstat=$(git -c core.quotePath=false diff --numstat "$range" | awk -F'\t' "$new_path"'NF >= 3 { print $1 "\t" $2 "\t" new_path() }')
fi
[ -n "$numstat" ] || { echo "source files 0, changed lines 0 (+0 -0); left out 0 files"; exit 0; }

paths=$(printf '%s\n' "$numstat" | cut -f3-)
lfsfile=$(mktemp "${TMPDIR:-/tmp}/diff-size.XXXXXX")
trap 'rm -f "$lfsfile"' EXIT
printf '%s\n' "$paths" | git -c core.quotePath=false check-attr --stdin filter 2>/dev/null | awk -F': ' '$3 == "lfs" { print $1 }' > "$lfsfile" || true

# the regex goes through the environment: `awk -v` would eat its backslashes
printf '%s\n' "$numstat" | SKIP_RE="$skip_re" awk -F'\t' -v lfsfile="$lfsfile" -v list="$list" '
  BEGIN { re = ENVIRON["SKIP_RE"]; while ((getline line < lfsfile) > 0) if (line != "") islfs[line] = 1 }
  {
    a = $1; d = $2; q = $3
    for (i = 4; i <= NF; i++) q = q "\t" $i
    if (a == "-" || d == "-") { why["binary"]++; skipped++; next }
    if (q in islfs) { why["lfs"]++; skipped++; next }
    if (q ~ re) {
      if (q ~ /(lock(\.yaml|\.json|b)?|go\.sum)$|shrinkwrap/) why["lockfile"]++
      else if (q ~ /\.snap$/) why["snapshot"]++
      else if (q ~ /\.(png|jpe?g|gif|webp|avif|ico|svg|bmp|tiff?|pdf|docx?|xlsx?|pptx?|odt|rtf|woff2?|ttf|otf|eot|mp3|mp4|mov|webm|m4v|wav|zip|gz|tgz|tar|7z|traineddata|wasm|node|so|dylib|dll|exe|bin)$/) why["media or binary"]++
      else why["generated"]++
      skipped++; next
    }
    files++; add += a; del += d
    if (list) printf "%6d  %s\n", a + d, q
  }
  END {
    s = ""
    for (k in why) s = s (s == "" ? "" : ", ") why[k] " " k
    printf "source files %d, changed lines %d (+%d -%d); left out %d files%s\n", files + 0, add + del, add + 0, del + 0, skipped + 0, (s == "" ? "" : " (" s ")")
  }'
