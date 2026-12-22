#!/bin/sh
# base-ref.sh: the ref a QA run compares the branch against, by one rule.
#
#   base-ref.sh <remote> <base>      e.g. base-ref.sh origin main
#   base-ref.sh --named <remote> <base>    the base the user asked for
#   base-ref.sh --fetch <remote> [<ref>]   e.g. --fetch origin refs/heads/my-branch
# sync: leave out from here
#   base-ref.sh --self-test
# sync: leave out to here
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

# sync: leave out from here
self_test() {
  t=$(mktemp -d) || exit 2
  fail=0
  me=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
  old=$(git hash-object --stdin </dev/null)
  export GIT_SSH_COMMAND=false # no case reaches a host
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
  want 'a base the user named' "$t/clone" origin/release 0 '' --named origin release
  want '   written with its remote' "$t/clone" origin/release 0 '' --named origin origin/release
  want '   never pushed: the local branch, exit 0' "$t/clone" feature 0 'since origin/feature is not here' --named origin feature
  want '   nowhere: no default stands in, exit 2' "$t/clone" '' 2 'There is no branch develop to measure from' --named origin develop
  g clone -q "$t/up" "$t/offline"
  (cd "$t/offline" && g remote set-url origin "$t/gone")
  want 'a failed fetch keeps the remote ref, with a note, exit 3' "$t/offline" origin/main 3 'Could not fetch origin main' origin main
  (cd "$t/offline" && g branch mine)
  want 'offline, a named base only here: exit 3' "$t/offline" mine 3 'since origin/mine is not here' --named origin mine
  want 'offline, a base not here takes the default as it stands, exit 4' "$t/offline" origin/main 4 'there is no origin/develop here: using origin/main' origin develop
  # A failed fetch is confirmed by the last fetch here, when that one brought the base.
  g clone -q "$t/up" "$t/known"
  (cd "$t/known" && g worktree add -q -b side "$t/side" && g fetch origin main) && mv "$t/up" "$t/off"
  want 'a failed fetch, and the last fetch here brought the base as it stands: exit 0' "$t/known" origin/main 0 'as the last fetch here left it' origin main
  want '   a second time too: the failed fetch left FETCH_HEAD alone' "$t/known" origin/main 0 'as the last fetch here left it' origin main
  want '   and from another worktree of the repo' "$t/side" origin/main 0 'as the last fetch here left it' origin main
  mv "$t/off" "$t/up"; sleep 1; (cd "$t/side" && g fetch origin release); mv "$t/up" "$t/off"
  want '   a later fetch of another branch, in any worktree, unsettles it: exit 3' "$t/known" origin/main 3 'it may be stale' origin main
  mv "$t/off" "$t/up"
  # This script's own fetch counts too, until it brings another branch.
  (cd "$t/known" && sh "$me" origin main >/dev/null 2>&1); mv "$t/up" "$t/off"
  want '   this script brought it: exit 0' "$t/known" origin/main 0 'as the last fetch here left it' origin main
  mv "$t/off" "$t/up"; (cd "$t/known" && sh "$me" origin release >/dev/null 2>&1); mv "$t/up" "$t/off"
  want '   then another branch: exit 3' "$t/known" origin/main 3 'it may be stale' origin main
  (cd "$t/known" && g update-ref -d refs/remotes/origin/release)
  way=$(cd "$t/known" && sh "$me" origin release 2>&1 >/dev/null | sed -n 's/.*run `\(.*\)` in your own terminal.*/\1/p')
  mv "$t/off" "$t/up"; (cd "$t/known" && eval "$way" >/dev/null 2>&1); mv "$t/up" "$t/off"
  want '   a base not here: the command its note gives settles it' "$t/known" origin/release 0 'as the last fetch here left it' origin release
  mv "$t/off" "$t/up"
  # --fetch: every branch, or one ref, with this git and with one before 2.29, which refuses the option.
  mkdir "$t/bin"; real=$(command -v git)
  printf '#!/bin/sh\nfor a; do [ "$a" != --no-write-fetch-head ] || exit 129; done\nexec "%s" "$@"\n' "$real" > "$t/bin/git"; chmod +x "$t/bin/git"
  (cd "$t/up" && g update-ref refs/pull/7/head release)
  for kind in this old; do
    was=$PATH; [ $kind = this ] || PATH=$t/bin:$PATH
    g clone -q "$t/up" "$t/all-$kind" && (cd "$t/up" && g branch "new-$kind" && g branch -f gone) && (cd "$t/all-$kind" && g fetch origin) && (cd "$t/up" && g branch -D gone && g commit -q --allow-empty -m newest)
    want "--fetch, $kind git: exit 0, nothing printed" "$t/all-$kind" '' 0 '' --fetch origin
    got=$(cd "$t/all-$kind" && git rev-parse origin/main; git rev-parse -q --verify refs/remotes/origin/gone); w=$(cd "$t/up" && git rev-parse main)
    if [ "$got" = "$w" ]; then echo "ok      and it brought the newest push and pruned"; else echo "FAIL    it left '$got', not $w"; fail=1; fi
    want '   one ref' "$t/all-$kind" '' 0 '' --fetch origin pull/7/head
    (cd "$t/all-$kind" && g fetch origin main); mv "$t/up" "$t/off"
    want '   a failed one keeps the exit and the words of git' "$t/all-$kind" '' 128 'does not appear to be a git repository' --fetch origin
    [ $kind = old ] || want "   and the record of the user's fetch" "$t/all-$kind" origin/main 0 'as the last fetch here left it' origin main
    mv "$t/off" "$t/up"; (cd "$t/all-$kind" && sh "$me" origin main && sh "$me" --fetch origin pull/7/head) >/dev/null 2>&1; mv "$t/up" "$t/off"
    want '   one ref that came in unsettles it' "$t/all-$kind" origin/main 3 'it may be stale' origin main
    mv "$t/off" "$t/up"; PATH=$was
  done
  # A clone whose own refspec covers one branch: the branch under test is fetched by its name.
  (cd "$t/up" && g branch -f work main)
  g clone -q --single-branch --branch main "$t/up" "$t/narrow"
  (cd "$t/narrow" && g fetch origin +refs/heads/work:refs/remotes/origin/work && g tag mine && g config --add remote.origin.fetch '+refs/tags/*:refs/tags/*' && g config fetch.pruneTags true)
  (cd "$t/up" && g checkout -q work && g commit -q --allow-empty -m 'the fix' && g checkout -q main)
  # is: name, what git prints in the narrow clone, what it should print
  is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: '$2', not '$3'"; fail=1; fi; }
  in_narrow() { (cd "$t/narrow" && git "$@" 2>/dev/null); }
  want '--fetch in a narrow clone' "$t/narrow" '' 0 '' --fetch origin
  is '   and its prune left a tag only this clone has' "$(in_narrow tag -l mine)" mine
  want '   the branch under test, by its name' "$t/narrow" '' 0 '' --fetch origin refs/heads/work
  work=$(cd "$t/up" && git rev-parse work)
  is '   and its ref is the pushed commit' "$(in_narrow rev-parse origin/work)" "$work"
  mv "$t/up" "$t/off"
  want '   a failed one keeps the exit and the words of git' "$t/narrow" '' 128 'does not appear to be a git repository' --fetch origin refs/heads/work
  is '   and the ref' "$(in_narrow rev-parse origin/work)" "$work"
  mv "$t/off" "$t/up"; (cd "$t/up" && g branch -D work)
  want '   a branch the remote no longer has: exit 0, a line' "$t/narrow" '' 0 'origin has no branch work.' --fetch origin refs/heads/work
  is '   and its ref is gone' "$(in_narrow rev-parse -q --verify refs/remotes/origin/work)" ''
  (cd "$t/up" && g branch lower && cd "$t/narrow" && g fetch origin +refs/heads/lower:refs/remotes/origin/lower)
  want '   a name in another letter case' "$t/narrow" '' 0 'origin has no branch Lower.' --fetch origin refs/heads/Lower
  is '   leaves the ref of the real one' "$(in_narrow for-each-ref --format='%(refname)' refs/remotes/origin/lower)" refs/remotes/origin/lower
  want '   one it never had' "$t/narrow" '' 0 'origin has no branch local-only.' --fetch origin refs/heads/local-only
  (cd "$t/narrow" && g config --unset-all remote.origin.fetch && g config remote.origin.fetch '+refs/tags/*:refs/tags/*')
  want '   with a refspec for tags alone' "$t/narrow" '' 0 '' --fetch origin
  is '   the tag stays too' "$(in_narrow tag -l mine)" mine
  # Online, a fetch that brings the branch works whatever else the repo's settings add to it.
  g clone -q "$t/up" "$t/tags" && (cd "$t/up" && g tag nightly) && (cd "$t/tags" && g fetch --tags && g config remote.origin.tagOpt --tags)
  (cd "$t/up" && g commit -q --allow-empty -m more && g tag -f nightly)
  want 'a tag that moved on the remote, with every tag fetched by config: exit 0' "$t/tags" origin/main 0 '' origin main
  want '   --fetch too' "$t/tags" '' 0 '' --fetch origin
  want '   and one ref' "$t/tags" '' 0 '' --fetch origin pull/7/head
  # A branch the remote deleted, whose ref is still here: no fetch can bring more of it.
  (cd "$t/up" && g branch epic) && (cd "$t/tags" && g fetch --no-tags origin) && (cd "$t/up" && g branch -D epic)
  want 'a branch the remote deleted: its ref as it last stood, exit 0' "$t/tags" origin/epic 0 'The branch epic is gone from origin' origin epic
  tip=$(cd "$t/known" && git rev-parse origin/main)
  for u in git@127.0.0.1:acme/shop.git ssh://me@127.0.0.1:1/acme/shop.git/; do
    (cd "$t/known" && g remote set-url origin "$u")
    case $u in git*) short=127.0.0.1:acme/shop;; *) short=ssh://127.0.0.1:1/acme/shop;; esac
    printf "%s\t\tbranch 'feature' of %s\n%s\tnot-for-merge\tbranch 'main' of %s\n" "$old" "$short" "$tip" "$short" > "$t/known/.git/FETCH_HEAD"
    want "   read from FETCH_HEAD's form of $u" "$t/known" origin/main 0 'as the last fetch here left it' origin main
    printf "%s\t\tbranch 'main' of %s\n" "$old" "$short" > "$t/known/.git/FETCH_HEAD"
    want '   never at another commit' "$t/known" origin/main 3 'it may be stale' origin main
  done
  old=$(cd "$t/clone" && git rev-parse main)
  for kind in tag branch; do
    g clone -q "$t/up" "$t/$kind"
    (cd "$t/$kind" && g "$kind" origin/main "$old")
    want "a $kind named origin/main never stands in for the remote branch" "$t/$kind" remotes/origin/main 0 'also named origin/main' origin main
    want "   nor for the remote's default" "$t/$kind" remotes/origin/main 0 'origin has no develop branch' origin develop
    got=$(cd "$t/$kind" && git rev-parse "$(sh "$me" origin main 2>/dev/null)"); w=$(cd "$t/up" && git rev-parse main)
    if [ "$got" = "$w" ]; then echo "ok      and the printed ref is the remote branch's commit"; else echo "FAIL the printed ref is $got, not $w"; fail=1; fi
  done
  g clone -q "$t/up" "$t/local"
  (cd "$t/local" && g remote rename origin other)
  want 'a repo whose remotes do not include this one: the local base, exit 3' "$t/local" main 3 'no remote origin' origin main
  (cd "$t/local" && g remote rename other origin)
  (cd "$t/local" && g remote remove origin)
  want 'no remote: the local base, with a stale note' "$t/local" main 0 'local main branch, since this repo has no remote origin: it may be stale' origin main
  (cd "$t/local" && g tag main "$old")
  want 'no remote, and a tag named main: the branch' "$t/local" heads/main 0 'also named main' origin main
  want 'no remote and no local base: nothing to compare' "$t/local" '' 2 'nothing to compare against' origin develop
  want 'no argument is a usage error' "$t/local" '' 2 'base-ref.sh <remote> <base>'
  # Refspecs that file remote refs in refs/heads/ and refs/tags/ (set by hand, or a mirror's): no fetch here moves a
  # local branch or tag, and each still works and fills its remote refs.
  g clone -q "$t/up" "$t/mirror"
  (cd "$t/mirror" && g checkout -q -b release origin/release && g checkout -q main && g commit -q --allow-empty -m 'not pushed' \
    && g tag snap && g checkout -q release && g config --add remote.origin.fetch '+refs/heads/*:refs/heads/*' \
    && g config --add remote.origin.fetch '+refs/heads/main:refs/tags/snap' && g config --add remote.origin.fetch '+refs/pull/*/head:refs/remotes/origin/pr/*' \
    && g config --add remote.origin.fetch '^refs/heads/skip')
  mine() { (cd "$t/$1" && git for-each-ref --format='%(refname) %(objectname)' refs/heads refs/tags); }
  was=$(mine mirror)
  (cd "$t/up" && g commit -q --allow-empty -m 'main moves' && g checkout -q release && g commit -q --allow-empty -m 'release moves' && g checkout -q main && g branch skip)
  want 'refspecs into refs/heads/ and refs/tags/: the base, exit 0' "$t/mirror" origin/main 0 '' origin main
  want '   --fetch the checked-out branch, which one of them covers' "$t/mirror" '' 0 '' --fetch origin refs/heads/release
  want '   --fetch' "$t/mirror" '' 0 '' --fetch origin
  want '   --fetch one ref' "$t/mirror" '' 0 '' --fetch origin pull/7/head
  is '   and no local branch or tag moved' "$(mine mirror)" "$was"
  is '   and origin/main and origin/release are the pushes' "$(cd "$t/mirror" && git rev-parse origin/main origin/release)" "$(cd "$t/up" && git rev-parse main release)"
  is '   and a refspec into refs/remotes/ still fills its ref' "$(cd "$t/mirror" && git rev-parse -q --verify refs/remotes/origin/pr/7)" "$(cd "$t/up" && git rev-parse refs/pull/7/head)"
  is '   and a negative refspec still keeps its branch out' "$(cd "$t/mirror" && git rev-parse -q --verify refs/remotes/origin/skip)" ''
  want '--fetch from a remote this repo does not have: exit 2, a line' "$t/mirror" '' 2 'There is no remote upstream here.' --fetch upstream
  # One that does not force, on a branch with a commit of its own: git refuses it, and would fail a fetch that worked.
  g clone -q "$t/up" "$t/noforce"
  (cd "$t/noforce" && g checkout -q -b side && g checkout -q main && g commit -q --allow-empty -m 'not pushed' && g checkout -q side \
    && g config --add remote.origin.fetch 'refs/heads/main:refs/heads/main') && (cd "$t/up" && g commit -q --allow-empty -m 'main moves on')
  was=$(mine noforce)
  want 'a refspec into refs/heads/ that does not force: the fetch works, exit 0' "$t/noforce" origin/main 0 '' origin main
  is '   and main stays' "$(mine noforce)" "$was"
  # Only a refspec for tags: no remote ref to refresh, so --fetch fetches nothing, and a tag that moved stays.
  g clone -q "$t/up" "$t/tagsonly"
  (cd "$t/tagsonly" && g config --unset-all remote.origin.fetch && g config remote.origin.fetch '+refs/tags/*:refs/tags/*')
  was=$(mine tagsonly)
  (cd "$t/up" && g commit -q --allow-empty -m 'nightly moves' && g tag -f nightly)
  want '--fetch with a refspec for tags alone' "$t/tagsonly" '' 0 '' --fetch origin
  is '   leaves the tag' "$(mine tagsonly)" "$was"
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}
# sync: leave out to here

# sync: leave out from here
[ "${1:-}" = --self-test ] && self_test
# sync: leave out to here
if [ "${1:-}" = --fetch ]; then
  shift
  case $# in 1|2) fetch_all "$@"; exit;; *) usage;; esac
fi
named=0
[ "${1:-}" != --named ] || { named=1; shift; }
[ $# -eq 2 ] || usage
resolve "$1" "$2"
