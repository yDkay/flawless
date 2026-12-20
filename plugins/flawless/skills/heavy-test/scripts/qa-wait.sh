#!/bin/sh
# Generated from shared/scripts/qa-wait.sh by tools/sync.mjs. Edit the source, not this copy.
# Bounded wait: every wait a QA skill makes runs through this script, so it
# always ends and the harness always wakes the session.
#
#   qa-wait.sh <max-seconds> '<check>'           poll until the check succeeds
#   qa-wait.sh --once <max-seconds> '<command>'  run a command once, bounded
#   qa-wait.sh --idle <max-seconds> ['<check>']  pause, ending early when the check succeeds
#   qa-wait.sh --self-test
#
# <check> and <command> are one shell string, run with `sh -c`, so pipes,
# `&&`, `||`, and redirections work. Poll mode runs the check every 2 seconds
# and prints the last attempt's output (last 5 lines) when it ends. Once mode
# runs the command a single time and passes its output through (for a crash
# re-run whose output goes to a log). In both modes an attempt that hangs is
# killed, with its whole process group, when the time runs out, so a curl
# with no timeout cannot outlive the bound, and the same happens when the
# wait itself is stopped (TERM, INT or HUP), with exit 143.
#
# An attempt is over when its shell ends. What it left running in the
# background (a server a check starts) is neither waited for nor killed, even
# when it still holds the check's output, which poll and idle mode therefore
# read from a file and never through a pipe. In once mode the output is the
# caller's own: what the command leaves running keeps a pipe the caller put
# behind it open (`| tail`), though this script has ended.
#
# Idle mode is the pause a lead makes between its tool calls while background
# subagents run (a rolling queue): their results reach it only between calls,
# so the pause ends early when the check succeeds (a child's .done marker) and
# is bounded at a few minutes (240 s in the heavy-test skill, inside the 5-minute cache of a
# subagent's context). It always exits 0, with
# `qa-wait: idle for <n> s` at the bound or `qa-wait: ready after <n> s` when the
# optional check succeeded first.
#
# Exit 0 with `qa-wait: ready after <n> s` (poll) or the command's own status
# (once); 124 with `qa-wait: timed out after <n> s`; 2 on a usage error.
# At most 3600 seconds. In a pipeline with a state file (heavy-test),
# run it from the main session as a background Bash task
# whose description starts with `qa-wait:`; the skill counts that task as a
# wait, so its turn may end. Inside a subagent, and in other skills, run it
# in the foreground with the Bash tool's timeout
# raised above the bound (the tool allows at most 600000 ms, so keep the
# bound under 580 seconds there).
#
# Needs perl (present on macOS and nearly every Linux) or, failing that,
# GNU or BusyBox `timeout`.
set -u

usage() { grep '^#   qa-wait.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

self_test() {
  t=$(mktemp -d) || exit 2
  fail=0
  # name, the longest it may take, want exit, a pattern its output must match, args...
  check() {
    name=$1 most=$2 want=$3 like=$4; shift 4
    at=$(date +%s)
    sh "$0" "$@" > "$t/out" 2>&1; got=$?
    took=$(( $(date +%s) - at )); said=$(cat "$t/out")
    case "$said" in $like) ok=1;; *) ok=0;; esac
    if [ "$got" = "$want" ] && [ "$took" -le "$most" ] && [ "$ok" = 1 ]; then echo "ok   $name"
    else echo "FAIL $name (exit $got after $took s, want $want in $most s: $said)"; fail=1; fi
  }
  # With perl, then with timeout alone (a PATH with no perl), where this machine has one.
  real=$PATH
  mkdir "$t/bin"
  for c in sh date sleep tail cat grep sed rm mktemp timeout wc seq touch; do
    at=$(command -v "$c") && ln -s "$at" "$t/bin/$c"
  done
  for with in perl timeout; do
    PATH=$real
    command -v "$with" >/dev/null 2>&1 || { echo "ok   skipped: no $with on this machine"; continue; }
    [ "$with" = timeout ] && PATH=$t/bin
    # Each child lives 8 s: a wait that takes that long has waited for it.
    check "$with: a check that succeeds and leaves a child holding its output is ready at once" 5 0 'qa-wait: ready after [0-4] s*' 7 'sleep 8 & exit 0'
    check "$with: one that fails and leaves a child times out at the bound" 6 124 'qa-wait: timed out after 2 s (last check exit 1)' 2 'sleep 8 & exit 1'
    check "$with: an idle pause ends early beside a child that holds the output" 5 0 'qa-wait: ready after [0-4] s*' --idle 7 'sleep 8 & exit 0'
    check "$with: a check that hangs is killed at the bound" 5 124 'qa-wait: timed out after 1 s (last check exit 124)*' 1 "sleep 4; touch '$t/ran-on'"
    check "$with: the last attempt's last 5 lines are printed, errors too" 5 124 'qa-wait: timed out after 1 s (last check exit 7)
3
4
5
6
why' 1 'seq 1 6; echo why >&2; exit 7'
    check "$with: a check that succeeds at its second try is ready, with that try's output alone" 9 0 'qa-wait: ready after [2-8] s
done' 20 "echo x >> '$t/$with'; test \$(wc -l < '$t/$with') -ge 2 && echo done || { echo early; exit 1; }"
    check "$with: once passes the output and the status through" 4 3 'out
err' --once 5 'echo out; echo err >&2; exit 3'
    check "$with: once ends at the bound" 6 124 '*qa-wait: timed out after 1 s' --once 1 'sleep 8'
    check "$with: an idle pause with no check ends at its bound" 5 0 'qa-wait: idle for 1 s' --idle 1
  done
  PATH=$real
  if command -v perl >/dev/null 2>&1; then
    check 'a killed check whose child left its process group ends at the bound' 6 124 'qa-wait: timed out after 1 s*' 1 "perl -e 'setpgrp(0, 0); sleep 8' & sleep 8"
    TMPDIR=$t/none check 'a temporary folder that cannot be written costs the output, not the wait' 5 0 'qa-wait: ready after [0-4] s' 5 'echo out'
  fi
  mkdir "$t/tmp"; TMPDIR=$t/tmp sh "$0" 5 'echo out' >/dev/null
  if [ -z "$(ls -A "$t/tmp")" ]; then echo 'ok   no temporary file is left'; else echo "FAIL a temporary file is left: $(ls -A "$t/tmp")"; fail=1; fi
  sleep 4
  if [ -e "$t/ran-on" ]; then echo 'FAIL a check killed at the bound ran on'; fail=1; else echo 'ok   a check killed at the bound is gone'; fi
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}

[ "${1:-}" = --self-test ] && self_test
once=0 idle=0
if [ "${1:-}" = "--once" ]; then once=1; shift; fi
if [ "${1:-}" = "--idle" ]; then idle=1; shift; fi
max=${1:-}
case "$max" in ''|*[!0-9]*) usage;; esac
[ "$max" -ge 1 ] && [ "$max" -le 3600 ] || usage
shift
if [ "$idle" = 1 ] && [ $# -eq 0 ]; then set -- false; fi
[ $# -eq 1 ] && [ -n "$1" ] || usage
check=$1

# Run `sh -c "$check"` in its own process group for at most $1 seconds.
# Exit status: the check's own, or 124 when it was killed at the bound.
bounded() {
  if command -v perl >/dev/null 2>&1; then
    perl -e '
      my $t = shift;
      my $pid = fork;
      die "fork: $!\n" unless defined $pid;
      if ($pid == 0) { setpgrp(0, 0); exec @ARGV or exit 127; }
      setpgrp($pid, $pid);
      $SIG{ALRM} = sub { kill "KILL", -$pid; waitpid($pid, 0); exit 124; };
      # the check sits in a group of its own, so a stopped wait takes it down too
      $SIG{TERM} = $SIG{INT} = $SIG{HUP} = sub { kill "KILL", -$pid; waitpid($pid, 0); exit 143; };
      alarm $t;
      waitpid($pid, 0);
      alarm 0;
      exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
    ' "$1" sh -c "$check"
  elif command -v timeout >/dev/null 2>&1; then
    timeout -s KILL "$1" sh -c "$check"
    r=$?
    # GNU timeout returns 137 (128 + KILL) when it had to kill the command
    [ "$r" = 137 ] && r=124
    return "$r"
  else
    echo "qa-wait: needs perl or timeout on PATH" >&2
    return 127
  fi
}

start=$(date +%s)
left() { echo $((start + max - $(date +%s))); }

if [ "$once" = 1 ]; then
  bounded "$max"
  rc=$?
  if [ "$rc" = 124 ] && [ "$(left)" -le 0 ]; then
    echo "qa-wait: timed out after $max s"
  fi
  exit "$rc"
fi

out=""; rc=1
while :; do
  t=$(left)
  if [ "$t" -le 0 ]; then
    if [ "$idle" = 1 ]; then echo "qa-wait: idle for $max s"; exit 0; fi
    echo "qa-wait: timed out after $max s (last check exit $rc)"
    [ -n "$out" ] && printf '%s\n' "$out"
    exit 124
  fi
  # The output goes to a file of this attempt's own, whose name is gone before the check starts, so a child that
  # holds it open never holds this script, and nothing is left behind however the wait ends. A temporary folder
  # that takes no byte (read-only, full) costs the output, never the check, which would fail as it writes.
  f=$(mktemp "${TMPDIR:-/tmp}/qa-wait.XXXXXX" 2>/dev/null) && { echo > "$f"; } 2>/dev/null || { [ -z "$f" ] || rm -f "$f"; f=/dev/null; }
  exec 3>"$f" 4<"$f"
  [ "$f" = /dev/null ] || rm -f "$f"
  bounded "$t" >&3 2>&3 3>&- 4<&-
  rc=$?
  out=$(tail -n 5 <&4)
  if [ "$rc" = 0 ]; then
    echo "qa-wait: ready after $(( $(date +%s) - start )) s"
    [ -n "$out" ] && printf '%s\n' "$out"
    exit 0
  fi
  [ "$rc" = 127 ] && [ -n "$out" ] && case "$out" in *"needs perl or timeout"*) printf '%s\n' "$out" >&2; exit 2;; esac
  t=$(left)
  [ "$t" -gt 2 ] && t=2
  [ "$t" -gt 0 ] && sleep "$t"
done
