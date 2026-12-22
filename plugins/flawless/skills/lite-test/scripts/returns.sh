#!/bin/sh
# Generated from shared/scripts/returns.sh by tools/sync.mjs. Edit the source, not this copy.
# Print the return block of one or more subagents from their agents files.
#
#   returns.sh <agents file> ...
#
# A subagent ends its agents file with a line that reads exactly RETURN, then
# its return lines, the last one `FILE: <that path>`; then it touches the
# marker (the same path with .done in place of .md) and replies with only its
# FILE: line. For each path this prints `== <path>` and the lines after the
# last RETURN line, or `== <path>: no return (<why>)` when the file cannot be
# read, has no RETURN line, its block does not end with a FILE: line, or that
# FILE: line names another file (a block copied from another dispatch, or a
# stale one, is never this dispatch's return). The FILE: path may be absolute,
# start with ~/, be relative to the current folder or to the agents file's
# folder, or sit in backticks or quotes; it must name this same file. A
# complete block whose marker is missing (the subagent stopped before its
# touch) is still printed, with `(no .done marker)` after the path. Windows
# line ends and blanks around RETURN are ignored, and so is a code fence
# around the block: when the first line after RETURN that is not blank opens
# a fence (``` or ~~~), it and the closing fence of the same kind on the last
# line that is not blank are left out, and the checks above apply to the
# lines between them. Exit 0 when every path has
# a complete block, 1 when one does not, 2 on a usage error.
set -u

usage() { grep '^#   returns.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# Whether the path a FILE: line names is the agents file itself.
names_self() { # agents file, FILE: value
  v=$2
  case "$v" in \`*\`|\"*\"|\'*\') v=${v#?}; v=${v%?};; esac
  case "$v" in '~/'*) v="$HOME/${v#\~/}";; esac
  [ -n "$v" ] || return 1
  [ "$v" -ef "$1" ] && return 0
  case "$v" in /*) return 1;; esac
  [ "$(dirname "$1")/$v" -ef "$1" ]
}

one() {
  f=$1
  if [ ! -f "$f" ]; then echo "== $f: no return (no agents file)"; return 1; fi
  if [ ! -r "$f" ]; then echo "== $f: no return (cannot read the agents file)"; return 1; fi
  note=''
  [ -f "${f%.md}.done" ] || note=' (no .done marker)'
  block=$(awk '{ sub(/\r$/, "") } { t = $0; gsub(/^[ \t]+|[ \t]+$/, "", t) } t == "RETURN" { n = 0; seen = 1; next } seen { b[++n] = $0; c[n] = t } END { if (!seen) exit 3; s = 0; e = 0; for (i = 1; i <= n && c[i] == ""; i++) ; if (i <= n && c[i] ~ /^(```|~~~)/) { s = i; k = substr(c[i], 1, 3); for (j = n; j > i && c[j] == ""; j--) ; if (j > i && c[j] ~ /^(```+|~~~+)$/ && substr(c[j], 1, 3) == k) e = j } for (i = 1; i <= n; i++) if (i != s && i != e) print b[i] }' "$f")
  case $? in
    0) ;;
    3) echo "== $f: no return (no RETURN line)$note"; return 1;;
    *) echo "== $f: no return (cannot read the agents file)"; return 1;;
  esac
  last=$(printf '%s\n' "$block" | awk 'NF { l = $0 } END { sub(/^[ \t]+/, "", l); print l }')
  case "$last" in
    FILE:*) ;;
    *) echo "== $f: no return (the block does not end with its FILE: line)$note"; return 1;;
  esac
  named=$(printf '%s\n' "${last#FILE:}" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
  if [ -z "$named" ]; then echo "== $f: no return (its FILE: line names no file)$note"; return 1; fi
  if ! names_self "$f" "$named"; then echo "== $f: no return (its FILE: line names another file: $named)$note"; return 1; fi
  echo "== $f$note"
  printf '%s\n' "$block"
}


[ $# -ge 1 ] || usage
status=0
for f in "$@"; do one "$f" || status=1; done
exit $status
