#!/bin/sh
# Bounded wait: every wait a QA skill makes runs through this script, so it
# always ends and the harness always wakes the session.
#
#   qa-wait.sh <max-seconds> '<check>'           poll until the check succeeds
#   qa-wait.sh --once <max-seconds> '<command>'  run a command once, bounded
#   qa-wait.sh --idle <max-seconds> ['<check>']  pause, ending early when the check succeeds
# sync: leave out from here
#   qa-wait.sh --self-test
# sync: leave out to here
#
# <check> and <command> are one shell string, run with `sh -c`, so pipes,
# `&&`, `||`, and redirections work. Poll mode runs the check every 2 seconds
# and prints the last attempt's output (last 5 lines) when it ends. Once mode
# runs the command a single time and passes its output through (for a crash
# re-run whose output goes to a log). In both modes an attempt that hangs is
# killed, with its whole process group, when the time runs out (TERM, then
# KILL a second later for what ignores it), so a curl
# with no timeout cannot outlive the bound, and the same happens when the
# wait itself is stopped (TERM, INT or HUP), with exit 143. The first attempt
# is always made, with a second at least.
#
# An attempt is over when its shell ends. What it left running in the
# background (a server a check starts) is neither waited for nor killed, even
# when it still holds the check's output, which poll and idle mode therefore
# read from a file and never through a pipe (a check that opens /dev/stdout by
# name may empty it on Linux). In once mode the output is the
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

# sync: leave out from here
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
  for c in sh date sleep tail head cat grep sed rm mktemp timeout wc seq touch; do
    at=$(command -v "$c") && ln -s "$at" "$t/bin/$c"
  done
  for with in perl timeout; do
    PATH=$real
    command -v "$with" >/dev/null 2>&1 || { echo "ok   skipped: no $with on this machine"; continue; }
    [ "$with" = timeout ] && PATH=$t/bin
    # Each child lives 8 s: a wait that takes that long has waited for it.
    check "$with: a check that succeeds and leaves a child holding its output is ready at once" 5 0 'qa-wait: ready after [0-4] s*' 7 'sleep 8 & exit 0'
    check "$with: a check that hangs is killed at the bound" 5 124 'qa-wait: timed out after 1 s (last check exit 124)*' 1 "sleep 4; touch '$t/ran-on'"
    check "$with: once passes the output and the status through" 4 3 'out
err' --once 5 'echo out; echo err >&2; exit 3'
  done
  PATH=$real
  check 'a check that fails and leaves a child times out at the bound' 6 124 'qa-wait: timed out after 2 s (last check exit 1)' 2 'sleep 8 & exit 1'
  check 'an idle pause ends early beside a child that holds the output' 5 0 'qa-wait: ready after [0-4] s*' --idle 7 'sleep 8 & exit 0'
  check "the last attempt's last 5 lines are printed, errors too, blank lines at the end left out" 5 124 'qa-wait: timed out after 1 s (last check exit 7)
3
4
5
6
why' 1 'seq 1 6; printf "why\n\n\n\n\n\n\n" >&2; exit 7'
  check "a check that succeeds at its second try is ready, with that try's output alone" 9 0 'qa-wait: ready after [2-8] s
done' 20 "echo x >> '$t/tries'; test \$(wc -l < '$t/tries') -ge 2 && echo done || { echo early; exit 1; }"
  check 'once ends at the bound' 6 124 '*qa-wait: timed out after 1 s' --once 1 'sleep 8'
  check 'an idle pause with no check ends at its bound' 5 0 'qa-wait: idle for 1 s' --idle 1
  TMPDIR=$t/none check 'a temporary folder that cannot be written costs the output, not the wait' 5 0 'qa-wait: ready after [0-4] s' 5 'echo out'
  if command -v perl >/dev/null 2>&1; then
    check 'a killed check whose child left its process group ends at the bound' 6 124 'qa-wait: timed out after 1 s*' 1 "perl -e 'setpgrp(0, 0); sleep 8' & sleep 8"
    check 'a check that ignores TERM ends a second after the bound' 6 124 'qa-wait: timed out after 1 s (last check exit 124)' 1 "trap '' TERM; sleep 4; touch '$t/ran-on'"
    # Ctrl-C reaches the whole group. A shell ignores it in a command it puts in the background, so perl starts this one.
    at=$(date +%s)
    perl -e '
      my $seen = shift; my $pid = fork;
      if (!$pid) { setpgrp(0, 0); $SIG{INT} = "DEFAULT"; exec @ARGV or exit 127; }
      for (1 .. 50) { last if -e $seen; select undef, undef, undef, 0.1; }
      kill "INT", -$pid; waitpid $pid, 0;
      exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
    ' "$t/tried" sh "$0" 9 "touch '$t/tried'; sleep 4; touch '$t/ran-on'" > "$t/out" 2>&1; got=$?
    took=$(( $(date +%s) - at ))
    if [ "$got" = 143 ] && [ "$took" -le 6 ]; then echo 'ok   Ctrl-C ends the wait'; else echo "FAIL Ctrl-C ends the wait (exit $got after $took s: $(cat "$t/out"))"; fail=1; fi
  fi
  # A clock that moves 5 s at every reading.
  mkdir "$t/clock"; echo 0 > "$t/now"; printf '#!/bin/sh\nn=$(( $(cat "%s") + 5 )); echo $n | tee "%s"\n' "$t/now" "$t/now" > "$t/clock/date"; chmod +x "$t/clock/date"
  said=$(PATH=$t/clock:$PATH sh "$0" 1 'echo tried; exit 7')
  case "$said" in *'(last check exit 7)
tried') echo 'ok   a bound that is over before the first try still gets that try';; *) echo "FAIL a bound that is over before the first try still gets that try ($said)"; fail=1;; esac
  sh "$0" 9 'head -c 3000000 /dev/zero | tr "\0" x; echo; echo the error' > "$t/out"; n=$(wc -c < "$t/out")
  if [ "$n" -gt 900000 ] && [ "$n" -lt 1001000 ] && [ "$(tail -n 1 "$t/out")" = 'the error' ]; then echo 'ok   of an output over 1 MB, the end is printed'; else echo "FAIL of an output over 1 MB, the end is printed (got $n bytes, the last: $(tail -c 40 "$t/out"))"; fail=1; fi
  mkdir "$t/tmp"; TMPDIR=$t/tmp sh "$0" 5 'echo out' >/dev/null
  if [ -z "$(ls -A "$t/tmp")" ]; then echo 'ok   no temporary file is left'; else echo "FAIL a temporary file is left: $(ls -A "$t/tmp")"; fail=1; fi
  sleep 4
  if [ -e "$t/ran-on" ]; then echo 'FAIL a check killed at the bound ran on'; fail=1; else echo 'ok   a check killed at the bound is gone'; fi
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}
# sync: leave out to here

# sync: leave out from here
[ "${1:-}" = --self-test ] && self_test
# sync: leave out to here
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
      # TERM first: a browser wrapper in the check then ends its command, which has a group of its own. KILL after
      # 1 s for what is left. 1 is WNOHANG: a shell that ended is no longer one of the group.
      sub over {
        kill "TERM", -$pid;
        for (1 .. 20) { waitpid($pid, 1); kill 0, -$pid or exit $_[0]; select(undef, undef, undef, 0.05); }
        kill "KILL", -$pid; waitpid($pid, 0); exit $_[0];
      }
      $SIG{ALRM} = sub { over(124) };
      # the check sits in a group of its own, so a stopped wait takes it down too
      $SIG{TERM} = $SIG{INT} = $SIG{HUP} = sub { over(143) };
      alarm $t;
      waitpid($pid, 0);
      alarm 0;
      exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
    ' "$1" sh -c "$check"
  elif command -v timeout >/dev/null 2>&1; then
    # KILL at once: without perl there is no browser wrapper to end its command.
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

out=""; rc=""
# bounded ends with 143 when Ctrl-C stops it, which bash takes for an answer of the check and tries again.
trap 'exit 143' INT
while :; do
  t=$(left)
  # The clock can turn between two reads of it: never over before the first try.
  [ -z "$rc" ] && [ "$t" -le 0 ] && t=1
  if [ "$t" -le 0 ]; then
    if [ "$idle" = 1 ]; then echo "qa-wait: idle for $max s"; exit 0; fi
    echo "qa-wait: timed out after $max s (last check exit $rc)"
    [ -n "$out" ] && printf '%s\n' "$out" | tail -n 5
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
  # The last 1 MB. head is for a child that writes as fast as tail reads, which would never end.
  out=$(tail -c 1000000 <&4 | head -c 1000000)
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
