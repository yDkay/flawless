#!/usr/bin/env bash
# diff-size.sh: how big a change is, for the lite-test size line.
#
#   diff-size.sh <range>                                   e.g. <base sha>...HEAD, or <anchor>..HEAD
#   diff-size.sh --list <range>                            also print each counted file with its lines
#   diff-size.sh --commits <anchor> <base-ref> [<head>]    only the branch's own commits since <anchor>
#   diff-size.sh --log|--patch --commits <anchor> <base-ref> [<head>]    those commits with their files, or their diffs
# sync: leave out from here
#   diff-size.sh --self-test
# sync: leave out to here
#
# Counts the files and the changed lines (added plus deleted) of
# `git diff --numstat <range>`, leaving out what is not source: lockfiles,
# snapshots, generated and build output, minified files and source maps,
# binaries (numstat shows `-`), media, fonts, and documents by extension, and
# any file Git LFS tracks. Prints one line:
#
#   source files <n>, changed lines <n> (+<a> -<b>); left out <k> files (<why>)
#
# --commits sums `git log --numstat <anchor>..<head> ^<base-ref>` per file
# instead (<head> is HEAD unless given, for example the remote head before a
# fast-forward): a retest sizes the developer's own commits since the report it
# is anchored on. A file two commits touched is one file, with both commits'
# lines. A merge counts only for what was changed by hand in it: git redoes the
# merge (--diff-merges=remerge) and compares, so a clean merge from the base
# branch adds nothing, and a conflict resolved by hand counts, its marker lines
# too. To redo one, git runs the merge drivers and filters of the user's config,
# and those may write to the checkout. So git does it in a git folder of its own
# in the temp folder, with no config: it only reads the user's objects and
# attributes, and every file is merged as text, so what a merge driver settled
# counts too. Replace refs and grafts are not followed. When git cannot redo the
# merges (before 2.36, a merge of three branches or more, a partial clone that
# lacks their files), --log and --patch show them as `git show --cc` does, the
# size leaves them out, and a line on stderr names them: the delta is then never
# empty.
#
# Run it from inside the repo. Reads only. Works with the awk and sed of
# macOS and of common Linux systems.
set -euo pipefail

# sync: leave out from here
if [ "${1:-}" = --self-test ]; then
  me=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
  t=$(mktemp -d); trap 'rm -rf "$t"' EXIT; bad=0
  for v in $(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p'); do unset "$v"; done
  g() { git -c core.hooksPath=/dev/null -c commit.gpgsign=false -c user.name=qa -c user.email=qa@localhost "$@" >/dev/null 2>&1; }
  fee() { printf '%s\n' "$1" 1 2 3 4 5 6 7 8 "${2:-9}" > fee.js; }
  # every driver, filter and converter of the user, each of which would write over fee.js
  hostile() {
    for k in merge.npm.driver 'merge.a.b c=d.driver' filter.f.clean filter.f.smudge diff.f.textconv diff.f.command diff.external; do git config "$1" "$k" "echo ran > '$t/r/fee.js'; cat '$t/r/fee.js'"; done
    git config "$1" merge.default npm; git config "$1" merge.renormalize true; git config "$1" diff.ignoreSubmodules all
  }
  add() { echo "$1" > "$1"; g add -A; g commit -m "$1"; }
  settle() { fee "$@"; g add -A; g commit -m merge; }
  # want <name> <source files> <text wanted on stderr, '' for none> <what main does> <what the branch does>,
  # on a branch tested at `fee = cents / 10`
  want() {
    rm -rf "$t/r"; g init "$t/r"; cd "$t/r"; g checkout -b main; fee 'fee = cents'; g add -A; g commit -m base
    g checkout -b work; fee 'fee = cents / 10'; g commit -am tested; a=$(git rev-parse HEAD)
    g checkout main; eval "$4"; g checkout work; eval "$5"
    got=$(bash "$me" --commits "$a" main 2>"$t/err") || got="exit $?"; err=$(cat "$t/err"); cd "$t"
    case "$got" in "source files $2, "*"; left out 0 files")
      if [ -z "$3" ]; then [ -n "$err" ] || { echo "ok   $1"; return; }
      else case "$err" in *"$3"*) echo "ok   $1"; return ;; esac; fi ;;
    esac
    echo "FAIL $1: $got $err"; bad=1
  }
  same="fee 'fee = cents * 1'; g commit -am same"
  by_hand="g merge --no-commit --no-ff main || :; settle 'fee = cents / 100'"
  want 'a conflict resolved by hand counts' 1 '' "$same" "$by_hand"
  want 'so does one settled by the side of the base' 1 '' "$same" "g merge main || :; settle 'fee = cents * 1'"
  want 'and a line edited in a merge with no conflict' 1 '' 'add other.js' "$by_hand"
  want 'a clean merge of the base adds nothing, in the same file too' 0 '' "add other.js; fee 'fee = cents' nine; g commit -am far" 'g merge --no-edit main'
  want 'nor to the commits of the branch' 1 '' 'add other.js' 'g merge --no-edit main; add own.js'
  want 'another branch merged in counts once, by its commits' 2 '' : 'g checkout -b kid; add kid.js; g checkout work; add own.js; g merge --no-edit kid'
  want 'a commit that changes nothing is an empty delta' 0 '' : 'g commit --allow-empty -m again'
  want 'a merge of three branches is named' 3 'cannot redo' : 'g checkout -b k1; add k1.js; g checkout -b k2 work; add k2.js; g checkout work; add own.js; g merge --no-edit k1 k2'
  export GIT_CONFIG_GLOBAL=$t/global; hostile --global
  for at in '*.js merge=npm' '*.js merge=x' '*.js filter=f diff=f' '*.css text'; do
    GIT_CONFIG_GLOBAL=/dev/null want "a user's drivers and filters never run ($at)" 1 '' "echo '$at' > .gitattributes; g add -A; g commit -m at; fee 'fee = cents' nine; g commit -am far" "g merge --no-edit main; add own.js; echo mine >> fee.js; hostile --local; export GIT_CONFIG_GLOBAL=$t/global"
    for m in --log --patch; do (cd "$t/r" && bash "$me" $m --commits "$a" main >/dev/null 2>&1) || bad=1; done
    if grep -q mine "$t/r/fee.js"; then echo 'ok      and an edit nobody committed stays'; else echo 'FAIL    an edit nobody committed is gone'; bad=1; fi
  done
  export GIT_CONFIG_GLOBAL=/dev/null
  want 'a submodule that moved counts, also when the repo ignores it' 1 '' : 'git update-index --add --cacheinfo "160000,$a,lib"; g config diff.ignoreSubmodules all; g commit -m bump'
  want '   the same resolved merge, read three ways' 1 '' "$same" "$by_hand"
  shown() { (cd "$t/r" && bash "$me" "$1" --commits "$a" main 2>/dev/null) | grep -q "$2" && echo "ok      $1 shows it" || { echo "FAIL    $1 lacks $2"; bad=1; }; }
  shown --log 'fee.js$'; shown --patch '^+fee = cents / 100'
  mkdir "$t/bin"; real=$(command -v git); printf '#!/bin/sh\nfor a; do [ "$a" != --diff-merges=remerge ] || { echo "fatal: unknown value" >&2; exit 128; }; done\nexec "%s" "$@"\n' "$real" > "$t/bin/git"; chmod +x "$t/bin/git"
  PATH=$t/bin:$PATH
  want 'on a git before 2.36 the merges are named' 1 'cannot redo' "$same" "$by_hand; add own.js"
  shown --patch 'cents / 100'; shown --log 'own.js$'
  printf '#!/bin/sh\nfor a; do [ "$a" != --diff-merges=remerge ] || { echo "error: no room" >&2; exit 0; }; done\nexec "%s" "$@"\n' "$real" > "$t/bin/git"
  want 'so are they when git fails at it and exits 0' 1 'cannot redo' "$same" "$by_hand; add own.js"
  want '   and with none, nothing is said' 1 '' : 'add own.js'
  [ $bad = 0 ] && echo 'all passed'
  exit $bad
fi
# sync: leave out to here

list=0
commits=0
show=
while :; do
  case "${1:-}" in
    --list) list=1; shift ;;
    --log|--patch) show=${1#--}; shift ;;
    --commits) commits=1; shift ;;
    *) break ;;
  esac
done
range=${1:-}
[ -n "$range" ] || { grep '^#   diff-size.sh ' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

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

tmp=$(mktemp -d "${TMPDIR:-/tmp}/diff-size.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
if [ "$commits" -eq 1 ]; then
  base=${2:-}
  [ -n "$base" ] || { grep '^#   diff-size.sh --commits ' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
  head=${3:-HEAD}
  from=$(git rev-parse --verify "$range^{commit}"); to=$(git rev-parse --verify "$head^{commit}"); not=$(git rev-parse --verify "$base^{commit}")
  case $show in
    log) how=(--name-status '--format=%h %aI %an %s') ;;
    patch) how=(-p) ;;
    *) how=(--numstat --format=) ;;
  esac
  how+=(--ignore-submodules=none --no-ext-diff --no-textconv)
  # The log with each merge redone, in a git folder that has no config (see the header).
  redo() (
    top=$(git rev-parse --show-toplevel) && format=$(git rev-parse --show-object-format) && objects=$(cd "$(git rev-parse --git-path objects)" && pwd) || exit 1
    attributes=$(git rev-parse --git-path info/attributes); shallow=$(git rev-parse --git-path shallow)
    for v in $(env | sed -n 's/^\(GIT_[A-Z_0-9]*\)=.*/\1/p'); do unset "$v"; done
    export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
    git init -q --template= --object-format="$format" "$tmp/r" && mkdir -p "$tmp/r/.git/info" && echo "$objects" > "$tmp/r/.git/objects/info/alternates" || exit 1
    [ ! -f "$attributes" ] || cp "$attributes" "$tmp/r/.git/info/attributes" || exit 1
    [ ! -f "$shallow" ] || cp "$shallow" "$tmp/r/.git/shallow" || exit 1
    GIT_DIR=$tmp/r/.git GIT_WORK_TREE=$top git -c core.quotePath=false log --diff-merges=remerge "${how[@]}" "$from..$to" "^$not"
  )
  # git can fail at it and exit 0, and it skips a merge of three branches or more
  # (its words are kept in a variable: a full temp folder would lose them)
  if ! err=$(redo 2>&1 > "$tmp/out") || [ -n "$err" ] || [ -n "$(git rev-list --min-parents=3 "$from..$to" "^$not")" ]; then
    git -c core.quotePath=false log --no-merges "${how[@]}" "$from..$to" "^$not" > "$tmp/out"
    merges=$(git rev-list --merges --abbrev-commit "$from..$to" "^$not" | tr '\n' ' ')
    if [ -n "$merges" ]; then
      [ -z "$show" ] || git -c core.quotePath=false show --cc "${how[@]}" $merges >> "$tmp/out"
      echo "Git cannot redo these merges to show what was changed by hand, so the size leaves them out: ${merges% }" >&2
    fi
  fi
  [ -z "$show" ] || { cat "$tmp/out"; exit 0; }
  numstat=$(awk -F'\t' "$new_path"'
    NF >= 3 {
      p = new_path()
      if (!(p in seen)) { seen[p] = 1; order[++n] = p }
      if ($1 == "-" || $2 == "-") bin[p] = 1; else { a[p] += $1; d[p] += $2 }
    }
    END { for (i = 1; i <= n; i++) { p = order[i]; if (p in bin) print "-\t-\t" p; else print a[p] "\t" d[p] "\t" p } }' "$tmp/out")
else
  numstat=$(git -c core.quotePath=false diff --numstat --ignore-submodules=none "$range" | awk -F'\t' "$new_path"'NF >= 3 { print $1 "\t" $2 "\t" new_path() }')
fi
[ -n "$numstat" ] || { echo "source files 0, changed lines 0 (+0 -0); left out 0 files"; exit 0; }

paths=$(printf '%s\n' "$numstat" | cut -f3-)
printf '%s\n' "$paths" | git -c core.quotePath=false check-attr --stdin filter 2>/dev/null | awk -F': ' '$3 == "lfs" { print $1 }' > "$tmp/lfs" || true

# the regex goes through the environment: `awk -v` would eat its backslashes
printf '%s\n' "$numstat" | SKIP_RE="$skip_re" awk -F'\t' -v lfsfile="$tmp/lfs" -v list="$list" '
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
