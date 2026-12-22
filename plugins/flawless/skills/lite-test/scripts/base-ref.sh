#!/bin/sh
# Generated from shared/scripts/base-ref.sh by tools/sync.mjs. Edit the source, not this copy.
# base-ref.sh: the ref a QA run compares the branch against, by one rule.
#
#   base-ref.sh <remote> <base>      e.g. base-ref.sh origin main
#   base-ref.sh --named <remote> <base>    the base the user asked for
#   base-ref.sh --fetch <remote> [<ref>]   e.g. --fetch origin refs/heads/my-branch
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
# remote's default), or `main` (local). When a tag or a branch here has that
# same short name, git would read that one first, so the ref is printed as
# `remotes/origin/main` (or `heads/main`), which names only the right one. The
# base branch is the ref without `remotes/` (or `heads/`) and `<remote>/`.
# Notes go to stderr, one line each: a fetch that failed (the remote ref is
# used as it stands), a branch the remote deleted, the remote's default
# standing in for a <base> the remote lacks, a local base, and a name another
# ref shares.
# Exit 0: the ref is confirmed. The fetch worked; or it failed, and the last
# fetch of this repo (the newest FETCH_HEAD of its worktrees: this script's, or
# the user's own `git fetch` a moment ago) brought that branch as it stands, so
# no newer commit of it reached HEAD; or the remote answered that it no longer has the
# branch, so no fetch can bring more; or the repo has no remote at all, so its
# local base is the only one. 3: the ref is not confirmed: any other failed fetch, or
# a local base that stands in for a remote one. It may be older than base work
# HEAD holds, so base-sha.mjs takes --stale with it. 4: the fetch failed, <base>
# is not here, and the remote's default stands in, so the branch may have left
# another base: base-sha.mjs takes --guess with it. Neither is a stop. 2:
# nothing exists to compare against, or a usage error.
#
# --named: no other branch stands in for <base>, which may be written with its
# <remote>/ too: the remote branch, else the local one (exit 0 when the remote
# answered that it has none: a branch never pushed), else exit 2 with a line that
# names it.
#
# --fetch is every other fetch a skill makes: the branches of <remote> the
# clone's own refspecs cover, pruned, or the one <ref>. The fetch and the prune
# go by the refspecs that fill refs/remotes/ alone: one for tags would make it
# delete the tags only this clone has. With none, there is no remote ref to
# refresh, and nothing is fetched; a <remote> this repo does not have is exit 2,
# with a line (with a <ref>, git's own exit). A clone made with --single-branch or --depth covers
# one branch, and its fetch works and leaves every other ref as it was, so the
# branch under test is fetched as refs/heads/<branch>: into
# refs/remotes/<remote>/<branch>, whatever the refspecs cover. When <remote> has
# no such branch, that ref goes, as a prune would take it, a line says so, and
# the exit is 0. Any other <ref> (a fork's pull/7/head) is brought in with no
# ref of its own. It prints nothing when it works, git's own words on stderr when
# it fails, and exits as git fetch did. A failed plain `git fetch` would empty
# FETCH_HEAD, the record of the user's own fetch; this one leaves it. One <ref>
# that came in replaces it, since that ref may hold newer base work.
#
# Run it from inside the repo. It fetches and reads; it changes no branch, no
# tag, no working tree, and no config: a fetch writes remote refs alone, even
# when a refspec of the remote's (a mirror's +refs/*:refs/*) would file a ref in
# refs/heads/ or refs/tags/. FETCH_HEAD names the branch after a fetch that
# worked, and stays as it was after one that failed (a git before 2.29 empties it).
set -u

usage() { grep '^#   base-ref.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# The refspecs of <remote> that fill refs/remotes/, and its negative ones, one a line.
tracking() { git config --get-all "remote.$1.fetch" | grep -E '^\^|:refs/remotes/'; }

# git fetch, quiet, with FETCH_HEAD left alone; what git said is in $said. The
# first argument is the remote, the rest git fetch's own. git also files each
# fetched ref where any refspec of the remote sends it, so --refmap names only
# those that fill refs/remotes/ (none: the command line's alone).
git_fetch() {
  maps=$(tracking "$1" | sed 's/^/--refmap=/'); shift
  [ -n "$maps" ] || maps=--refmap=
  for keep in --no-write-fetch-head ''; do
    said=$(set -f; IFS='
'; LC_ALL=C GIT_TERMINAL_PROMPT=0 git fetch -q $keep $maps "$@" 2>&1 >/dev/null)
    code=$?
    [ $code = 129 ] || break # 129: a git before 2.29, which lacks the option
  done
  return $code
}

# One branch, with no tags and no submodules (as every fetch here): a tag that moved or a submodule
# whose remote is gone would fail a fetch that did bring the branch. A fetch
# that works is recorded, so a later offline run knows what came last.
fetch_branch() {
  git_fetch "$1" --no-tags --no-recurse-submodules "$1" "+refs/heads/$2:refs/remotes/$1/$2" || return $?
  fetched_line "$1" "$2" 2>/dev/null > "$(git rev-parse --git-path FETCH_HEAD)"
  return 0
}

# The line FETCH_HEAD holds for <remote>'s <branch> at the commit its remote ref
# holds: the branch, and the remote's URL with no user and no .git.
fetched_line() {
  printf "%s\t\tbranch '%s' of %s\n" "$(git rev-parse "refs/remotes/$1/$2")" "$2" \
    "$(git remote get-url "$1" | sed -e 's|^\([A-Za-z+]*://\)\{0,1\}[^/@]*@|\1|' -e 's|/*$||' -e 's|\.git$||')"
}

# Whether the last fetch of this repo, from any of its worktrees, brought
# <remote>'s <branch> as it stands here.
last_fetch_has() {
  common=$(git rev-parse --git-common-dir)
  last=$(ls -t "$common/FETCH_HEAD" "$common"/worktrees/*/FETCH_HEAD 2>/dev/null | head -n1)
  [ -n "$last" ] && sed 's/not-for-merge//' "$last" | grep -qxF "$(fetched_line "$1" "$2")"
}

# --fetch <remote> [<ref>]
fetch_all() {
  case "${2-}" in
    refs/heads/?*)
      fetch_branch "$1" "${2#refs/heads/}" && return 0
      code=$?
      if echo "$said" | grep -q 'find remote ref'; then
        echo "$1 has no branch ${2#refs/heads/}." >&2
        # Only a ref of this exact name: on a disk that ignores letter case, Feature would delete feature's.
        gone=refs/remotes/$1/${2#refs/heads/}
        git for-each-ref --format='%(refname)' "$gone" | grep -qxF "$gone" && git update-ref -d "$gone"
        return 0
      fi ;;
    ?*)
      git_fetch "$1" --no-tags --no-recurse-submodules "$1" "$2" && { : > "$(git rev-parse --git-path FETCH_HEAD)"; return 0; }
      code=$? ;;
    *)
      git remote get-url "$1" >/dev/null 2>&1 || { echo "There is no remote $1 here." >&2; return 2; }
      # One refspec a line, split on newlines alone.
      specs=$(tracking "$1")
      echo "$specs" | grep -q '^[^^]' || return 0
      set -f; IFS='
'
      git_fetch "$1" --prune --no-tags --no-recurse-submodules "$1" $specs && return 0
      code=$? ;;
  esac
  echo "$said" >&2
  return $code
}

# The name to print for a full ref: its short one, unless another ref has it too.
say() {
  name=$(git rev-parse --abbrev-ref=strict "$1")
  [ -n "$name" ] || name=$1
  [ "$name" = "$2" ] || echo "A tag or a branch here is also named $2, so the base is written $name." >&2
  echo "$name"
}

resolve() {
  remote=$1 base=$2
  [ $named = 0 ] || base=${base#"$remote/"}
  has_remote=0
  git remote get-url "$remote" >/dev/null 2>&1 && has_remote=1
  if [ $has_remote = 1 ]; then
    fetched=0
    fetch_branch "$remote" "$base" && fetched=1
    if git rev-parse --verify -q "refs/remotes/$remote/$base" >/dev/null; then
      code=0
      if [ $fetched = 0 ]; then
        if echo "$said" | grep -q 'find remote ref'; then
          echo "The branch $base is gone from $remote: using $remote/$base as it last stood here." >&2
        elif last_fetch_has "$remote" "$base"; then
          echo "Could not fetch $remote $base: using $remote/$base as the last fetch here left it, with nothing fetched since." >&2
        else
          echo "Could not fetch $remote $base: using $remote/$base as it stands; it may be stale." >&2
          code=3
        fi
      fi
      say "refs/remotes/$remote/$base" "$remote/$base"
      return $code
    fi
  fi
  if [ $has_remote = 1 ] && [ $named = 0 ]; then
    branch=$(git symbolic-ref -q "refs/remotes/$remote/HEAD" 2>/dev/null)
    branch=${branch#"refs/remotes/$remote/"}
    [ -n "$branch" ] || branch=$(GIT_TERMINAL_PROMPT=0 git ls-remote --symref "$remote" HEAD 2>/dev/null \
      | sed -n 's|^ref: refs/heads/\(.*\)[[:space:]]HEAD$|\1|p' | head -n1)
    if [ -n "$branch" ]; then
      fetched=0
      if fetch_branch "$remote" "$branch"; then
        fetched=1
        note="$remote has no $base branch: using $remote/$branch, its default branch."
      else
        note="Could not fetch $remote, and there is no $remote/$base here: using $remote/$branch, its default branch, as it stands; it may be stale. To settle it, run \`git fetch --refmap= --no-tags $remote +refs/heads/$base:refs/remotes/$remote/$base\` in your own terminal, then start again."
      fi
      if git rev-parse --verify -q "refs/remotes/$remote/$branch" >/dev/null; then
        echo "$note" >&2
        say "refs/remotes/$remote/$branch" "$remote/$branch"
        [ $fetched = 1 ] || return 4
        return 0
      fi
    fi
  fi
  if git rev-parse --verify -q "refs/heads/$base" >/dev/null; then
    if [ $named = 1 ] && [ $has_remote = 1 ]; then why="$remote/$base is not here"
    elif [ $has_remote = 1 ]; then why="$remote has no $base and no default branch"; else why="this repo has no remote $remote"; fi
    echo "Base is the local $base branch, since $why: it may be stale." >&2
    say "refs/heads/$base" "$base"
    [ $named = 0 ] || ! echo "${said-}" | grep -q 'find remote ref' || return 0
    [ -z "$(git remote)" ] || return 3
    return 0
  fi
  if [ $named = 1 ]; then
    echo "There is no branch $base to measure from, on $remote or here. Name one that exists." >&2
    [ $has_remote = 0 ] || echo "$said" | grep -q 'find remote ref' || echo "The fetch failed too: $said" >&2
    return 2
  fi
  echo "No $remote/$base, no $remote/HEAD, and no local $base: nothing to compare against." >&2
  return 2
}


if [ "${1:-}" = --fetch ]; then
  shift
  case $# in 1|2) fetch_all "$@"; exit;; *) usage;; esac
fi
named=0
[ "${1:-}" != --named ] || { named=1; shift; }
[ $# -eq 2 ] || usage
resolve "$1" "$2"
