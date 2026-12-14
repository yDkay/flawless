#!/usr/bin/env bash
# served.sh: which checkout the dev server at a URL is serving.
#
#   served.sh <base-url> <repo-root>
#   e.g. served.sh http://localhost:3000 "$(git rev-parse --show-toplevel)"
#
# Finds the process listening on the URL's port and the folder it runs in,
# then prints one line that starts with one word:
#
#   this     <folder>   the process runs inside <repo-root>
#   other    <folder>   it runs inside another worktree of the same repository
#   none     nothing listens on the port
#   unknown  <why>      it could not tell (no lsof, a container, another repo)
#
# Only "other" is a problem: that server serves another checkout's code.
# Reads only, never touches the process. Works on macOS and Linux (lsof, or
# /proc for the folder).
set -uo pipefail

url=${1:-}
root=${2:-}
[ -n "$url" ] && [ -n "$root" ] || { sed -n '4,5p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

hostport=$(printf '%s' "$url" | sed -E 's#^[A-Za-z]+://##; s#/.*$##; s#^[^@]*@##')
case "$hostport" in
  \[*\]:*) port=${hostport##*]:} ;;
  \[*\]) port="" ;;
  *:*) port=${hostport##*:} ;;
  *) port="" ;;
esac
if [ -z "$port" ]; then
  case "$url" in https:*) port=443 ;; *) port=80 ;; esac
fi

command -v lsof >/dev/null 2>&1 || { echo "unknown no lsof on this machine to find the process on port $port"; exit 0; }
pid=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | head -1)
[ -n "$pid" ] || { echo "none nothing listens on port $port"; exit 0; }

cwd=$(lsof -a -d cwd -p "$pid" -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)
[ -n "$cwd" ] || cwd=$(readlink "/proc/$pid/cwd" 2>/dev/null || true)
[ -n "$cwd" ] || { echo "unknown cannot read the folder of process $pid on port $port (another user's or a container's)"; exit 0; }

top=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null || true)
[ -n "$top" ] || { echo "unknown process $pid on port $port runs in $cwd, outside any git checkout (a container or a built app)"; exit 0; }

common() { (cd "$1" && cd "$(git rev-parse --git-common-dir)" && pwd -P) 2>/dev/null; }
here_top=$(cd "$root" 2>/dev/null && pwd -P)
their_top=$(cd "$top" 2>/dev/null && pwd -P)

if [ -n "$here_top" ] && [ "$their_top" = "$here_top" ]; then
  echo "this $cwd"
elif [ -n "$(common "$root")" ] && [ "$(common "$root")" = "$(common "$top")" ]; then
  echo "other $their_top"
else
  echo "unknown process $pid on port $port runs in $their_top, another repository"
fi
