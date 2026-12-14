#!/bin/sh
# Generated from shared/scripts/base-ref.sh by tools/sync.mjs. Edit the source, not this copy.
# base-ref.sh: the ref a QA run compares the branch against, by one rule.
#
#   base-ref.sh <remote> <base>      e.g. base-ref.sh origin main
#   base-ref.sh --self-test
#
# The first of these that exists wins:
#   1. <remote>/<base>, after one fetch of that branch;
#   2. the remote's default branch, after one fetch of it: <remote>/HEAD, else
#      the branch `git ls-remote --symref <remote> HEAD` names, since a
#      single-branch clone has no <remote>/HEAD;
#   3. the local branch <base>, when the repo has no <remote> or the remote
#      has neither: it may be behind what others pushed, so a line says so.
# Each fetch names its refspec, +refs/heads/<b>:refs/remotes/<remote>/<b>, so
# it updates the remote ref even in a single-branch clone, whose own refspec
# covers one branch and would fill only FETCH_HEAD.
# Prints the ref on stdout, one line: `origin/main`, `origin/master` (the
# remote's default), or `main` (local). The base branch is that ref without
# its `<remote>/`. Notes go to stderr, one line each: a fetch that failed (the
# remote ref is used as it stands), the remote's default standing in for a
# <base> the remote lacks, and a local base. Exit 0 with a ref, 2 when nothing
# exists to compare against, or on a usage error.
#
# Run it from inside the repo. It fetches and reads; it changes no branch,
# no working tree, and no config.
set -u

usage() { grep '^#   base-ref.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

fetch_branch() {
  GIT_TERMINAL_PROMPT=0 git fetch -q "$1" "+refs/heads/$2:refs/remotes/$1/$2" >/dev/null 2>&1
}

resolve() {
  remote=$1 base=$2
  has_remote=0
  git remote get-url "$remote" >/dev/null 2>&1 && has_remote=1
  if [ $has_remote = 1 ]; then
    fetched=0
    fetch_branch "$remote" "$base" && fetched=1
    if git rev-parse --verify -q "refs/remotes/$remote/$base" >/dev/null; then
      [ $fetched = 1 ] || echo "Could not fetch $remote $base: using $remote/$base as it stands; it may be stale." >&2
      echo "$remote/$base"
      return 0
    fi
    branch=$(git symbolic-ref -q --short "refs/remotes/$remote/HEAD" 2>/dev/null)
    branch=${branch#"$remote"/}
    [ -n "$branch" ] || branch=$(GIT_TERMINAL_PROMPT=0 git ls-remote --symref "$remote" HEAD 2>/dev/null \
      | sed -n 's|^ref: refs/heads/\(.*\)[[:space:]]HEAD$|\1|p' | head -n1)
    if [ -n "$branch" ]; then
      if fetch_branch "$remote" "$branch"; then
        note="$remote has no $base branch: using $remote/$branch, its default branch."
      else
        note="Could not fetch $remote, and there is no $remote/$base here: using $remote/$branch, its default branch, as it stands; it may be stale."
      fi
      if git rev-parse --verify -q "refs/remotes/$remote/$branch" >/dev/null; then
        echo "$note" >&2
        echo "$remote/$branch"
        return 0
      fi
    fi
  fi
  if git rev-parse --verify -q "refs/heads/$base" >/dev/null; then
    if [ $has_remote = 1 ]; then why="$remote has no $base and no default branch"; else why="this repo has no remote $remote"; fi
    echo "Base is the local $base branch, since $why: it may be stale." >&2
    echo "$base"
    return 0
  fi
  echo "No $remote/$base, no $remote/HEAD, and no local $base: nothing to compare against." >&2
  return 2
}

self_test() {
  t=$(mktemp -d) || exit 2
  fail=0
  me=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
  g() { git -c user.name=qa -c user.email=qa@localhost -c init.defaultBranch=main "$@" >/dev/null 2>&1; }
  # want: name, dir, wanted stdout, wanted exit, text wanted on stderr ('' for none), args...
  want() {
    name=$1 dir=$2 out=$3 code=$4 err=$5; shift 5
    got=$(cd "$dir" && sh "$me" "$@" 2>"$t/err"); c=$?
    e=$(cat "$t/err")
    if [ "$got" != "$out" ] || [ "$c" != "$code" ]; then echo "FAIL $name (printed '$got', exit $c; want '$out', exit $code)"; fail=1; return; fi
    if [ -z "$err" ] && [ -n "$e" ]; then echo "FAIL $name (unexpected note: $e)"; fail=1; return; fi
    case "$e" in *"$err"*) echo "ok   $name";; *) echo "FAIL $name (note '$e' lacks '$err')"; fail=1;; esac
  }
  g init -q "$t/up" && (cd "$t/up" && g commit -q --allow-empty -m base && g branch master)
  g clone -q "$t/up" "$t/clone"
  (cd "$t/clone" && g checkout -q -b feature && g commit -q --allow-empty -m change)
  echo more > "$t/up/f" && (cd "$t/up" && g add f && g commit -q -m 'base moves on' && g branch release)
  want 'the remote branch, fetched' "$t/clone" origin/main 0 '' origin main
  ahead=$(cd "$t/clone" && git rev-list --count main..origin/main)
  if [ "$ahead" = 1 ]; then echo "ok   the fetch moved origin/main"; else echo "FAIL the fetch did not move origin/main"; fail=1; fi
  want 'a base the remote lacks takes its default, with a note' "$t/clone" origin/main 0 'origin has no develop branch: using origin/main' origin develop
  g clone -q --single-branch --branch master "$t/up" "$t/single"
  want 'a single-branch clone fetches the named base' "$t/single" origin/release 0 '' origin release
  want 'a single-branch clone finds the default, with a note' "$t/single" origin/main 0 'origin has no develop branch: using origin/main' origin develop
  g clone -q "$t/up" "$t/offline"
  (cd "$t/offline" && g remote set-url origin "$t/gone")
  want 'a failed fetch keeps the remote ref, with a note' "$t/offline" origin/main 0 'Could not fetch origin main' origin main
  want 'offline, a base not here takes the default as it stands' "$t/offline" origin/main 0 'there is no origin/develop here: using origin/main' origin develop
  g clone -q "$t/up" "$t/local"
  (cd "$t/local" && g remote remove origin)
  want 'no remote: the local base, with a stale note' "$t/local" main 0 'local main branch, since this repo has no remote origin: it may be stale' origin main
  want 'no remote and no local base: nothing to compare' "$t/local" '' 2 'nothing to compare against' origin develop
  want 'no argument is a usage error' "$t/local" '' 2 'base-ref.sh <remote> <base>'
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}

[ "${1:-}" = --self-test ] && self_test
[ $# -eq 2 ] || usage
resolve "$1" "$2"
