#!/bin/sh
# Print the return block of one or more subagents from their agents files.
#
#   returns.sh <agents file> ...
# sync: leave out from here
#   returns.sh --self-test
# sync: leave out to here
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

# sync: leave out from here
self_test() {
  t=$(mktemp -d) || exit 2
  fail=0
  check() { # name, want exit, args...
    name=$1 want=$2; shift 2
    sh "$0" "$@" >/dev/null 2>&1; got=$?
    if [ "$got" = "$want" ]; then echo "ok   $name"; else echo "FAIL $name (exit $got, want $want)"; fail=1; fi
  }
  has() { # name, text wanted in the output, args...
    name=$1 want=$2; shift 2
    case "$(sh "$0" "$@" 2>&1)" in *"$want"*) echo "ok   $name";; *) echo "FAIL $name"; fail=1;; esac
  }
  printf 'evidence\nRETURN\nITEMS: none\nFILE: %s/a.md\n' "$t" > "$t/a.md"; : > "$t/a.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: %s/b.md\n' "$t" > "$t/b.md"
  printf 'evidence only\n' > "$t/c.md"; : > "$t/c.done"
  printf 'RETURN\nITEMS: 1\n' > "$t/d.md"; : > "$t/d.done"
  printf 'RETURN\nSTALE-LINE\nFILE: x\nmore evidence\nRETURN\nITEMS: 2\nFILE: %s/e.md\n\n' "$t" > "$t/e.md"; : > "$t/e.done"
  printf 'evidence\r\n RETURN \r\nITEMS: none\r\nFILE: %s/f.md\r\n' "$t" > "$t/f.md"; : > "$t/f.done"
  printf 'evidence\nRETURN\nITEMS: 1\n' > "$t/g.md"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: %s/a.md\n' "$t" > "$t/h.md"; : > "$t/h.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: /different-dispatch.md\n' > "$t/i.md"; : > "$t/i.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: \n' > "$t/j.md"; : > "$t/j.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: `%s/k.md`  \n' "$t" > "$t/k.md"; : > "$t/k.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: l.md\n' > "$t/l.md"; : > "$t/l.done"
  mkdir "$t/real"; ln -s "$t/real" "$t/link"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: %s/real/m.md\n' "$t" > "$t/real/m.md"; : > "$t/real/m.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: %s/a.md\nmore after the FILE line\n' "$t" > "$t/n.md"; : > "$t/n.done"
  printf 'evidence\nRETURN\n\n```text\nITEMS: none\nFILE: %s/o.md\n```\n' "$t" > "$t/o.md"; : > "$t/o.done"
  printf 'evidence\nRETURN\n~~~\nITEMS: none\nFILE: %s/p.md\n~~~\n\n' "$t" > "$t/p.md"; : > "$t/p.done"
  printf 'evidence\nRETURN\n```text\nITEMS: none\n```\n' > "$t/q.md"; : > "$t/q.done"
  printf 'evidence\nRETURN\n```text\nITEMS: none\nFILE: %s/a.md\n```\n' "$t" > "$t/r.md"; : > "$t/r.done"
  printf 'evidence\nRETURN\nITEMS: none\nFILE: %s/s.md\n```\n' "$t" > "$t/s.md"; : > "$t/s.done"
  printf 'evidence\nRETURN\n```text\nITEMS: none\nFILE: %s/u.md\n```\nmore after the fence\n' "$t" > "$t/u.md"; : > "$t/u.done"
  check 'a complete block passes' 0 "$t/a.md"
  check "a block whose FILE: line names another dispatch's file fails" 1 "$t/h.md"
  has 'and says which file it names' "names another file: $t/a.md" "$t/h.md"
  check 'a FILE: line naming a file that does not exist fails' 1 "$t/i.md"
  check 'an empty FILE: line fails' 1 "$t/j.md"
  check 'a FILE: path in backticks with trailing blanks passes' 0 "$t/k.md"
  check "a FILE: path relative to the agents file's folder passes" 0 "$t/l.md"
  check 'the same file through a linked folder passes' 0 "$t/link/m.md"
  check 'a line after the FILE: line fails' 1 "$t/n.md"
  check 'a complete block without its marker passes' 0 "$t/b.md"
  has 'and names the missing marker' 'no .done marker' "$t/b.md"
  check 'no RETURN line fails' 1 "$t/c.md"
  check 'a block without its FILE line fails' 1 "$t/d.md"
  check 'an incomplete block without its marker fails' 1 "$t/g.md"
  check 'the last RETURN block is the one read' 0 "$t/e.md"
  check 'Windows line ends and blanks around RETURN pass' 0 "$t/f.md"
  check 'a missing file fails' 1 "$t/none.md"
  check 'one bad path among good ones fails' 1 "$t/a.md" "$t/c.md"
  check 'no argument is a usage error' 2
  check 'a block inside a ``` fence after RETURN is read' 0 "$t/o.md"
  check 'a block inside a ~~~ fence is read' 0 "$t/p.md"
  check 'an unfenced block is still read' 0 "$t/a.md"
  check 'a fenced block with no FILE: line fails' 1 "$t/q.md"
  check 'a fenced block whose FILE: line names another file fails' 1 "$t/r.md"
  check 'a closing fence with no opening fence fails' 1 "$t/s.md"
  check 'a line after the closing fence fails' 1 "$t/u.md"
  case "$(sh "$0" "$t/o.md")" in *'```'*) echo "FAIL a fence line is printed"; fail=1;; *'ITEMS: none'*) echo "ok   the fence lines are left out of the printed block";; *) echo "FAIL the fenced block is not printed"; fail=1;; esac
  out=$(sh "$0" "$t/e.md")
  case "$out" in *'ITEMS: 2'*) case "$out" in *STALE-LINE*) echo "FAIL the earlier block leaks into the output"; fail=1;; *) echo "ok   only the last block is printed";; esac;; *) echo "FAIL the last block is not printed"; fail=1;; esac
  case "$(sh "$0" "$t/f.md")" in *"$(printf '\r')"*) echo "FAIL a carriage return is printed"; fail=1;; *) echo "ok   no carriage return is printed";; esac
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}
# sync: leave out to here

[ $# -ge 1 ] || usage
# sync: leave out from here
[ "$1" = --self-test ] && self_test
# sync: leave out to here
status=0
for f in "$@"; do one "$f" || status=1; done
exit $status
