#!/bin/sh
# Generated from shared/scripts/qa-wait.sh by tools/sync.mjs. Edit the source, not this copy.
# Bounded wait: every wait a QA skill makes runs through this script, so it
# always ends and the harness always wakes the session.
#
#   qa-wait.sh <max-seconds> '<check>'           poll until the check succeeds
#   qa-wait.sh --once <max-seconds> '<command>'  run a command once, bounded
#   qa-wait.sh --idle <max-seconds> ['<check>']  pause, ending early when the check succeeds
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
    [ -n "$out" ] && printf '%s\n' "$out" | tail -n 5
    exit 124
  fi
  out=$(bounded "$t" 2>&1)
  rc=$?
  if [ "$rc" = 0 ]; then
    echo "qa-wait: ready after $(( $(date +%s) - start )) s"
    [ -n "$out" ] && printf '%s\n' "$out" | tail -n 5
    exit 0
  fi
  [ "$rc" = 127 ] && [ -n "$out" ] && case "$out" in *"needs perl or timeout"*) printf '%s\n' "$out" >&2; exit 2;; esac
  t=$(left)
  [ "$t" -gt 2 ] && t=2
  [ "$t" -gt 0 ] && sleep "$t"
done
