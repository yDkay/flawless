#!/bin/bash
# Tests for shared/scripts/state.sh, which flips the STEP lines of heavy-test's
# state file. They call the real script, unchanged, on state files built in a temp folder, once under sh
# (as a plain `sh state.sh` runs it) and once under bash (as the skills run it), and record what it does today.
#
#   bash tools/tests/state.test.sh      prints one line per case, exit 1 when any failed
#
# The cases come from the script's header, heavy-test's SKILL.md (State file, exits 1, 3 and 4),
# references/retest.md (a re-test's STEP lines) and docs/DESIGN.md.
# Where the script does something other than a document says, the case asserts what the script does
# and its comment names the finding (the step 1 tidy notes, "Findings").
#
# The script reads only its arguments and the ground-check.log beside the state file, so nothing here
# reaches a real run: every file lives in one temp folder, removed at the end.
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
STATE_SH="$ROOT/shared/scripts/state.sh"
NODE=${NODE:-node}
T=$(mktemp -d) || exit 2
trap 'rm -rf "$T"' EXIT

fails=0
WHY=""
# <condition>; is <name>: the case passes when the condition just before it held.
is() {
  local rc=$?
  if [ "$rc" -eq 0 ]; then echo "ok   $1"; else
    fails=$((fails + 1))
    echo "FAIL $1: ${WHY:-exit ${RC:-none}; stdout $(printf '%s' "${OUT:-}" | head -c 200 | tr '\n' '|'); stderr $(printf '%s' "${ERR:-}" | head -c 200 | tr '\n' '|')}"
  fi
  WHY=""
}

# st <args...>: run state.sh under $SH; sets RC, OUT (stdout) and ERR (stderr).
st() { OUT=$("$SH" "$STATE_SH" "$@" 2>"$T/err"); RC=$?; ERR=$(cat "$T/err"); }

# A fresh folder and state file per case. The full run's template from heavy-test's SKILL.md.
full() {
  D=$(mktemp -d "$T/case.XXXXXX"); F="$D/heavy-test-state.md"
  cat > "$F" <<'EOF'
STEP 1 digest : PENDING
STEP 2 run    : PENDING
STEP 3 audit  : PENDING
STEP 4 report : PENDING
SWEEP: off
AUDIENCE: dev
RUN FOLDER: none
RULE: do not end a turn while any STEP is PENDING, except to wait for your own subagents, workflow, or a qa-wait: task, or after setting a STEP to a HOLD state.sh allows (state.sh - reasons). A decision never holds.
EOF
}
# A re-test's STEP lines, from references/retest.md.
retest() {
  D=$(mktemp -d "$T/case.XXXXXX"); F="$D/heavy-test-state.md"
  cat > "$F" <<'EOF'
STEP 0 gather and anchor : PENDING
STEP 1 code check and scope : PENDING
STEP 2 runtime : PENDING
STEP 3 attribution and verdict : PENDING
STEP 4 round report : PENDING
MODE: retest
HEAD: abc1234
EOF
}
line() { sed -n "$1p" "$F"; }
sum() { cksum < "$F"; }
# A touch -t stamp for <minutes> ago (BSD date, then GNU date).
ago() {
  local t=$(( $(date +%s) - $1 * 60 ))
  date -r "$t" +%Y%m%d%H%M.%S 2>/dev/null || date -d "@$t" +%Y%m%d%H%M.%S
}
leftovers() { [ -z "$(find "$D" -name '.state.*' 2>/dev/null)" ]; }

# Every HOLD reason the skills' files name (SKILL.md, references/retest.md, step-0.md, phase-2-run.md,
# phase-3-audit.md, stack.md, local-qa.md); `stack: <what failed>` is the free form.
DOCUMENTED='branch changed
branch not checked out
PR branch not checked out
Playwright CLI missing
Chromium build missing
config unusable
digest missing
no verdict list from step 2
user paused
full run recommended
fetch failed, delta empty
fetch failed, push not seen
checkout on another branch
branch rewritten on the remote
unpushed local commits
merge blocked by a local edit
stack: rebuild for the head
stack: head not served'

for SH in sh bash; do
  P="[$SH]"

  # --- usage, a missing file, reasons, show --------------------------------------------------------
  full
  st; [ "$RC" -eq 2 ]; is "$P no argument is a usage error (exit 2)"
  WHY="stderr: $ERR"; grep -q 'state.sh <file> done <steps>' "$T/err"; is "$P the usage lists the commands on stderr"
  st "$F"; [ "$RC" -eq 2 ]; is "$P a file with no command is a usage error"
  st "$F" frobnicate; [ "$RC" -eq 2 ]; is "$P an unknown command is a usage error"
  st "$F" done; [ "$RC" -eq 2 ]; is "$P done with no step is a usage error"
  st "$F" done 1 2; [ "$RC" -eq 2 ]; is "$P done with two step arguments is a usage error"
  st "$F" done 1,x; [ "$RC" -eq 2 ]; is "$P a step list with a letter is a usage error"
  st "$F" hold 1; [ "$RC" -eq 2 ]; is "$P hold with no reason is a usage error"
  st "$F" abandon 1; [ "$RC" -eq 2 ]; is "$P abandon takes no step"
  st "$F" set 1; [ "$RC" -eq 2 ]; is "$P set with no state is a usage error"
  st "$F" field ANCHOR; [ "$RC" -eq 2 ]; is "$P field with no value is a usage error"
  WHY="stdout: $OUT"; [ -z "$OUT" ]; is "$P a usage error prints no file"
  before=$(sum)
  st "$D/missing.md" done 1
  [ "$RC" -eq 3 ]; is "$P a missing state file exits 3"
  grep -q 'no state file at' "$T/err"; is "$P and says so"
  [ ! -e "$D/missing.md" ]; is "$P and creates nothing"
  st - reasons
  [ "$RC" -eq 0 ]; is "$P '- reasons' needs no file (exit 0)"
  REASONS_OUT=$OUT
  WHY="missing: $(printf '%s\n' "$DOCUMENTED" | while IFS= read -r r; do printf '%s\n' "$REASONS_OUT" | grep -qxF -- "$r" || printf '[%s] ' "$r"; done)"
  sh -c 'printf "%s\n" "$1" | while IFS= read -r r; do printf "%s\n" "$2" | grep -qxF -- "$r" || exit 1; done' _ "$DOCUMENTED" "$REASONS_OUT"; is "$P every reason the skills name is on the list"
  st "$D/missing.md" reasons; [ "$RC" -eq 0 ] && [ "$OUT" = "$REASONS_OUT" ]; is "$P reasons with a missing file still prints the list"
  st "$F" show; [ "$RC" -eq 0 ] && [ "$OUT" = "$(cat "$F")" ] && [ "$(sum)" = "$before" ]; is "$P show prints the file unchanged"

  # --- done, resume, pending: the flips and their exits ---------------------------------------------
  full; cp "$F" "$D/before.md"; st "$F" done 1
  [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : DONE" ]; is "$P done 1 flips STEP 1 to DONE, keeping its name"
  [ "$(tail -n +2 "$F")" = "$(tail -n +2 "$D/before.md")" ]; is "$P and leaves the other lines as they were"
  [ "$OUT" = "$(cat "$F")" ]; is "$P and prints the file"
  leftovers; is "$P and leaves no temporary file"
  st "$F" done 1; [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : DONE" ]; is "$P done on a DONE step exits 0 (a step already there counts)"
  st "$F" done 2,3; [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : DONE" ] && [ "$(line 3)" = "STEP 3 audit  : DONE" ]; is "$P done 2,3 flips both"
  before=$(sum); st "$F" done 9
  [ "$RC" -eq 1 ] && grep -q 'no STEP 9 line in the file' "$T/err"; is "$P done on a step with no line exits 1"
  [ "$OUT" = "$(cat "$F")" ] && [ "$(sum)" = "$before" ]; is "$P and still prints the unchanged file"
  st "$F" done 4,9; [ "$RC" -eq 1 ] && [ "$(line 4)" = "STEP 4 report : DONE" ]; is "$P a list with one step missing exits 1 and flips the rest"
  full; st "$F" done all; [ "$RC" -eq 0 ] && [ "$(grep -c ': DONE$' "$F")" -eq 4 ]; is "$P done all flips every STEP line"
  st "$F" resume 2
  [ "$RC" -eq 1 ] && grep -q 'STEP 2 is DONE, not HOLD' "$T/err" && [ "$(line 2)" = "STEP 2 run    : DONE" ]; is "$P resume on a DONE step exits 1 (it could not move)"
  st "$F" pending 1,2; [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : PENDING" ] && [ "$(line 2)" = "STEP 2 run    : PENDING" ]; is "$P pending sends DONE steps back to PENDING"
  st "$F" pending 1; [ "$RC" -eq 0 ]; is "$P pending on a PENDING step exits 0"
  st "$F" resume 1; [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : PENDING" ]; is "$P resume on a PENDING step exits 0"
  st "$F" hold 2 user paused; st "$F" resume 2
  [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : PENDING" ]; is "$P resume sends a HOLD back to PENDING"
  st "$F" hold 3 user paused; st "$F" done 3
  [ "$RC" -eq 0 ] && [ "$(line 3)" = "STEP 3 audit  : DONE" ]; is "$P done flips a HOLD to DONE"
  # Finding: an empty step list is not a usage error; it names no step, flips nothing and exits 0.
  full; before=$(sum); st "$F" done ''
  [ "$RC" -eq 0 ] && [ "$(sum)" = "$before" ]; is "$P done '' exits 0 and changes nothing (finding)"

  # --- hold and its reasons -------------------------------------------------------------------------
  full; st "$F" hold 2 user paused
  [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : HOLD (user paused)" ]; is "$P hold with an allowed reason writes HOLD (<reason>)"
  st "$F" hold 2 config unusable; [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : HOLD (config unusable)" ]; is "$P hold on a HOLD step replaces the reason"
  full; all_ok=yes
  while IFS= read -r r; do
    case "$r" in 'stack: <'*) continue ;; esac
    full; st "$F" hold 1 "$r"
    if [ "$RC" -ne 0 ] || [ "$(line 1)" != "STEP 1 digest : HOLD ($r)" ]; then all_ok="no: $r (exit $RC)"; break; fi
  done <<EOF
$REASONS_OUT
EOF
  WHY=$all_ok; [ "$all_ok" = yes ]; is "$P hold accepts every reason the list prints but its placeholder"
  full; before=$(sum); st "$F" hold 2 'the user should decide'
  [ "$RC" -eq 4 ] && grep -q 'is not a pause this skill allows' "$T/err"; is "$P a reason not on the list is refused with exit 4"
  grep -q '^user paused$' "$T/err"; is "$P and the refusal lists the allowed reasons"
  [ "$(sum)" = "$before" ] && [ -z "$OUT" ] && leftovers; is "$P and the file is unchanged and not printed"
  # Each refusal below must be the reason list's own (not the ground check's), so the exact match is what is tested.
  refused() { [ "$RC" -eq 4 ] && grep -q 'is not a pause this skill allows' "$T/err"; }
  st "$F" hold 2 'User Paused'; refused; is "$P a reason must match exactly, case included"
  st "$F" hold 2 'user paused.'; refused; is "$P a reason with a word added is refused"
  st "$F" hold 2 user; refused; is "$P a part of an allowed reason is refused (user)"
  st "$F" hold 1 branch; refused; is "$P a part of an allowed reason is refused (branch)"
  st "$F" hold 2 'paused'; refused; is "$P the end of an allowed reason is refused (paused)"
  st "$F" hold 2 'stack: <the failing check, or the Known failures row>'
  [ "$RC" -eq 4 ]; is "$P the list's placeholder line itself is refused"
  printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"
  st "$F" hold 2 'stack: '; refused; is "$P 'stack: ' with nothing after it is refused by the list, even beside a fresh failed check"
  rm -f "$D/ground-check.log"
  # The reason may hold any character but a newline: a newline becomes a space.
  full; st "$F" hold 2 "user
paused"
  [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : HOLD (user paused)" ]; is "$P a newline in a reason becomes a space"
  full; st "$F" done 2; st "$F" hold 2 user paused
  [ "$RC" -eq 1 ] && grep -q 'STEP 2 is DONE, not PENDING or HOLD' "$T/err" && [ "$(line 2)" = "STEP 2 run    : DONE" ]; is "$P hold on a DONE step exits 1 and leaves it"
  st "$F" hold 9 user paused; [ "$RC" -eq 1 ]; is "$P hold on a step with no line exits 1"

  # --- the free stack: reason and ground-check.log ----------------------------------------------------
  full; before=$(sum); st "$F" hold 2 'stack: the api does not answer'
  [ "$RC" -eq 4 ] && grep -q 'needs a failed ground check from the last 30 minutes' "$T/err" && [ "$(sum)" = "$before" ]; is "$P a free stack: reason with no ground-check.log is refused (exit 4)"
  full; st "$F" hold 2 'stack: rebuild for the head'
  [ "$RC" -eq 0 ]; is "$P 'stack: rebuild for the head' needs no ground check"
  full; st "$F" hold 2 'stack: head not served'
  [ "$RC" -eq 0 ]; is "$P 'stack: head not served' needs no ground check"
  full; printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: the api does not answer'
  [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : HOLD (stack: the api does not answer)" ]; is "$P a free stack: reason with a fresh failed health line is accepted"
  full; printf '2026-11-18T07:00:00.000Z smoke exit 3\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: sign-in fails'
  [ "$RC" -eq 0 ]; is "$P a fresh failed smoke line is enough too"
  full; printf '2026-11-18T07:00:00.000Z health exit 1\n2026-11-18T07:05:00.000Z health exit 0\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: the api does not answer'
  [ "$RC" -eq 4 ]; is "$P an older failure under a newer passing health line is refused"
  # Finding: the loader's comment beside QA_GROUND_LOG says the newest line of the log must be a failed
  # check; state.sh reads the newest health line and the newest smoke line apart, so a failed smoke line
  # under a newer passing health line still counts.
  full; printf '2026-11-18T07:00:00.000Z smoke exit 1\n2026-11-18T07:05:00.000Z health exit 0\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: the api does not answer'
  [ "$RC" -eq 0 ]; is "$P the newest smoke line still counts after a passing health line (finding)"
  # Finding: stack.md says a failed check recorded in the last 30 minutes; state.sh never reads a line's
  # time, only the log file's age, so a failed line from hours ago counts once any newer line is written.
  full; printf '2026-11-18T01:00:00.000Z health exit 2\n2026-11-18T07:00:00.000Z smoke exit 0\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: the api does not answer'
  [ "$RC" -eq 0 ]; is "$P the 30 minutes are the log file's age, not the failed line's (finding)"
  full; printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: <the failing check, or the Known failures row>'
  [ "$RC" -eq 4 ]; is "$P the placeholder line is refused even beside a fresh failed check"
  full; printf '2026-11-18T07:00:00.000Z health exit 0\n2026-11-18T07:01:00.000Z smoke exit 0\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: the api does not answer'
  [ "$RC" -eq 4 ]; is "$P a log of passing checks is refused"
  # Recheck R04: the log names no user, so another user's failed smoke under the default user's newer
  # passing one is refused. That is why another user's account (a 401 or 403 the ready page rule does not
  # take) is never a stack: HOLD: phase-2-run.md's codes make that user's items ⬜ and go on.
  full; printf '2026-11-18T07:00:00.000Z health exit 0\n2026-11-18T07:01:00.000Z smoke exit 2\n2026-11-18T07:02:00.000Z smoke exit 0\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: smoke bob answered 403'
  [ "$RC" -eq 4 ] && [ "$(line 2)" = "STEP 2 run    : PENDING" ]; is "$P another user's failed smoke under a newer passing default smoke is refused"
  full; printf '2026-11-18T07:00:00.000Z health exit 1 (then a note)\n' > "$D/ground-check.log"; st "$F" hold 2 'stack: x'
  [ "$RC" -eq 4 ]; is "$P a line that does not end with the exit code is not read"
  full; printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; touch -t "$(ago 25)" "$D/ground-check.log"; st "$F" hold 2 'stack: x'
  [ "$RC" -eq 0 ]; is "$P a failed line in a log written 25 minutes ago is accepted"
  full; printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; touch -t "$(ago 35)" "$D/ground-check.log"; st "$F" hold 2 'stack: x'
  [ "$RC" -eq 4 ]; is "$P a failed line in a log written 35 minutes ago is refused"
  full; printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; touch -t 202001010000 "$D/ground-check.log"; st "$F" set 2 'HOLD (stack: x)'
  [ "$RC" -eq 4 ]; is "$P set applies the same 30 minute rule"

  # --- abandon and set --------------------------------------------------------------------------------
  full; st "$F" done 1; st "$F" hold 2 user paused; st "$F" abandon
  [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : DONE" ] && [ "$(line 2)" = "STEP 2 run    : ABANDONED" ] && [ "$(line 4)" = "STEP 4 report : ABANDONED" ]; is "$P abandon turns PENDING and HOLD into ABANDONED and keeps DONE"
  st "$F" pending 2; [ "$RC" -eq 1 ] && grep -q 'not DONE or HOLD' "$T/err"; is "$P pending on an ABANDONED step exits 1"
  st "$F" done 2; [ "$RC" -eq 1 ]; is "$P done on an ABANDONED step exits 1"
  st "$F" set 2,3,4 PENDING; [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 2 run    : PENDING" ] && [ "$(line 4)" = "STEP 4 report : PENDING" ]; is "$P set brings ABANDONED steps back to PENDING"
  st "$F" set 1 ABANDONED; [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : ABANDONED" ]; is "$P set writes ABANDONED"
  st "$F" set 1 'HOLD (user paused)'; [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : HOLD (user paused)" ]; is "$P set writes an allowed HOLD"
  before=$(sum); st "$F" set 1 'HOLD (my choice)'
  [ "$RC" -eq 4 ] && [ "$(sum)" = "$before" ]; is "$P set refuses a HOLD on another reason (exit 4), file unchanged"
  st "$F" set 1 WORKING; [ "$RC" -eq 2 ] && grep -q 'a state is PENDING, DONE, ABANDONED or HOLD' "$T/err"; is "$P set refuses a state that is not one of the four (exit 2)"
  st "$F" set 1 'hold (user paused)'; [ "$RC" -eq 2 ]; is "$P set takes the state words in capitals only"
  full; st "$F" abandon; st "$F" abandon; [ "$RC" -eq 0 ]; is "$P abandon twice exits 0"
  D=$(mktemp -d "$T/case.XXXXXX"); F="$D/s.md"; printf 'AUDIENCE: dev\n' > "$F"; st "$F" abandon
  [ "$RC" -eq 1 ] && grep -q 'no STEP lines in the file' "$T/err"; is "$P abandon on a file with no STEP line exits 1"

  # --- field ---------------------------------------------------------------------------------------------
  full; st "$F" field AUDIENCE qa
  [ "$RC" -eq 0 ] && [ "$(line 6)" = "AUDIENCE: qa" ] && [ "$(grep -c '^AUDIENCE:' "$F")" -eq 1 ]; is "$P field rewrites a NAME: line in place"
  st "$F" field ANCHOR 3f2a9c1; [ "$RC" -eq 0 ] && [ "$(tail -n 1 "$F")" = "ANCHOR: 3f2a9c1" ]; is "$P field adds a missing line at the end"
  st "$F" field 'PAUSE AFTER' 2; [ "$RC" -eq 0 ] && grep -qx 'PAUSE AFTER: 2' "$F"; is "$P a NAME may hold a space"
  st "$F" field 'PAUSE AFTER' none; [ "$(grep -c '^PAUSE AFTER:' "$F")" -eq 1 ] && grep -qx 'PAUSE AFTER: none' "$F"; is "$P and is rewritten, not added twice"
  st "$F" field 'RUN FOLDER' '/a "quoted" path\with\backslashes'
  [ "$RC" -eq 0 ] && grep -qxF 'RUN FOLDER: /a "quoted" path\with\backslashes' "$F"; is "$P a value keeps quotes and backslashes as typed"
  before=$(sum); st "$F" field 'STEP 1' DONE
  [ "$RC" -eq 2 ] && grep -q 'use done, hold, resume, pending or set for STEP lines' "$T/err" && [ "$(sum)" = "$before" ]; is "$P field refuses a STEP name (exit 2)"
  st "$F" field 'a/b' x; [ "$RC" -eq 2 ]; is "$P field refuses a NAME with other characters"
  # Finding: the STEP refusal is case-sensitive while STEP lines are read in any case, so a lowercase
  # name adds a line that stop-check reads as a STEP line.
  st "$F" field 'step 9' 'HOLD (my choice)'
  [ "$RC" -eq 0 ] && grep -qx 'step 9: HOLD (my choice)' "$F"; is "$P field takes a lowercase 'step 9' name and adds a STEP-like line (finding)"

  # --- STEP line forms ----------------------------------------------------------------------------------
  D=$(mktemp -d "$T/case.XXXXXX"); F="$D/s.md"
  cat > "$F" <<'EOF'
- STEP 1 digest: PENDING
1. STEP 2 run: PENDING
   step 3 audit : pending
* STEP 4 report : PENDING (chain 2 out)
STEP 5 has no colon PENDING
RULE: do not end a turn while any STEP is PENDING
EOF
  st "$F" done 1,2,3,4
  [ "$RC" -eq 0 ] && [ "$(line 1)" = "- STEP 1 digest: DONE" ] && [ "$(line 2)" = "1. STEP 2 run: DONE" ] && [ "$(line 3)" = "   step 3 audit : DONE" ] && [ "$(line 4)" = "* STEP 4 report : DONE" ]; is "$P bullets, numbers, indentation, lower case and a note all flip"
  [ "$(line 6)" = "RULE: do not end a turn while any STEP is PENDING" ]; is "$P the RULE line is not a STEP line"
  st "$F" done 5; [ "$RC" -eq 1 ] && [ "$(line 5)" = "STEP 5 has no colon PENDING" ]; is "$P a STEP line needs a colon"
  D=$(mktemp -d "$T/case.XXXXXX"); F="$D/s.md"; printf 'STEP 1 digest : DONE (24 items)\nSTEP 2 run : PENDING\n' > "$F"; st "$F" done 1
  [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 1 digest : DONE (24 items)" ]; is "$P done on a DONE line with a note exits 0 and keeps the note"

  # --- a re-test's file (references/retest.md) ------------------------------------------------------
  retest; st "$F" done 0
  [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 0 gather and anchor : DONE" ]; is "$P a re-test's STEP 0 flips"
  st "$F" hold 1 full run recommended; [ "$RC" -eq 0 ] && [ "$(line 2)" = "STEP 1 code check and scope : HOLD (full run recommended)" ]; is "$P a re-test holds STEP 1 on full run recommended"
  st "$F" resume 1; st "$F" done 1; st "$F" pending 0,1
  [ "$RC" -eq 0 ] && [ "$(line 1)" = "STEP 0 gather and anchor : PENDING" ] && [ "$(line 2)" = "STEP 1 code check and scope : PENDING" ]; is "$P a restart sends 0 and 1 back to PENDING in one call"
  st "$F" field HEAD def5678; [ "$(line 7)" = "HEAD: def5678" ]; is "$P a restart records the new head"
  st "$F" done all; [ "$RC" -eq 0 ] && [ "$(grep -c ': DONE$' "$F")" -eq 5 ]; is "$P done all ends a re-test"

  # --- the file keeps its mode and inode (copied back, never moved) ------------------------------------
  full; chmod 640 "$F"; inode=$(ls -i "$F" | awk '{print $1}'); st "$F" done 1
  [ "$(ls -l "$F" | cut -c1-10)" = "-rw-r-----" ] && [ "$(ls -i "$F" | awk '{print $1}')" = "$inode" ]; is "$P a flip keeps the file's mode and inode"

  # --- paused, which stop-check reads --------------------------------------------------------------------
  full; st "$F" paused; [ "$RC" -eq 1 ]; is "$P paused exits 1 with no HOLD"
  # Finding: the header says the file is printed in every case but 2, 3 and 4; paused prints nothing.
  [ -z "$OUT" ]; is "$P paused prints nothing (finding)"
  st "$F" hold 3 user paused; st "$F" paused; [ "$RC" -eq 0 ] && [ -z "$OUT" ]; is "$P paused exits 0 on an allowed HOLD"
  full; printf 'STEP 1 digest : HOLD (my choice)\n' > "$F"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P paused exits 1 on a HOLD written in by hand on another reason"
  printf 'STEP 1 digest : hold (user paused)\n' > "$F"; st "$F" paused
  [ "$RC" -eq 0 ]; is "$P paused reads hold in any case"
  printf 'STEP 1 digest : HOLD (user paused)   \n' > "$F"; st "$F" paused
  [ "$RC" -eq 0 ]; is "$P paused allows spaces after the closing bracket"
  printf 'STEP 1 digest : HOLD (user paused) since 10:00\n' > "$F"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P text after the closing bracket makes the reason unknown"
  printf 'STEP 1 digest : HOLD (user)\n' > "$F"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P a HOLD on a part of an allowed reason is no pause"
  printf 'NOTE: HOLD (user paused)\nSTEP 1 digest : PENDING\n' > "$F"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P a HOLD outside a STEP line does not count"
  printf 'STEP 1 digest : HOLD (stack: <the failing check, or the Known failures row>)\n' > "$F"; printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P the placeholder written in by hand is no pause, even beside a failed check"
  rm -f "$D/ground-check.log"
  printf 'STEP 2 run : HOLD (stack: rebuild for the head)\n' > "$F"; st "$F" paused
  [ "$RC" -eq 0 ]; is "$P stack: rebuild for the head pauses with no log"
  printf 'STEP 2 run : HOLD (stack: the api (port 4000) does not answer)\n' > "$F"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P a free stack: HOLD with no log is no pause"
  printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; touch -t 202001010000 "$D/ground-check.log"; st "$F" paused
  [ "$RC" -eq 0 ]; is "$P a free stack: HOLD pauses on a failed line of any age, brackets inside kept"
  printf '2026-11-18T07:00:00.000Z health exit 1\n2026-11-18T08:00:00.000Z health exit 0\n' > "$D/ground-check.log"; st "$F" paused
  [ "$RC" -eq 1 ]; is "$P once the ground check passes again it is no pause"
  retest; st "$F" done 0; st "$F" hold 1 unpushed local commits; st "$F" paused
  [ "$RC" -eq 0 ]; is "$P paused reads a re-test's HOLD"

  # --- stop-check, the check before a turn ends (it took over from the Stop hook guard.sh) ------------
  full; st "$F" stop-check
  [ "$RC" -eq 1 ] && printf '%s' "$OUT" | grep -q "the heavy-test run is mid-run: $F" && printf '%s' "$OUT" | grep -q '^STEP 1 digest : PENDING$'; is "$P stop-check exits 1 on a PENDING step, naming the file and the steps"
  printf '%s' "$OUT" | grep -q 'Do not end the turn, unless it only waits' && printf '%s' "$OUT" | grep -q 'state.sh <file> done <n>'; is "$P and says how to go on, with the wait exception"
  sum0=$(sum); st "$F" stop-check; [ "$(sum)" = "$sum0" ]; is "$P stop-check leaves the file as it was"
  ! printf '%s' "$OUT" | grep -q '^RULE:'; is "$P the RULE line is not listed as a step"
  st "$F" done 1,2; st "$F" stop-check
  [ "$RC" -eq 1 ] && ! printf '%s' "$OUT" | grep -q 'STEP 1' && printf '%s' "$OUT" | grep -q '^STEP 3 audit  : PENDING$'; is "$P it lists only the steps still open"
  st "$F" done all; st "$F" stop-check
  [ "$RC" -eq 0 ] && printf '%s' "$OUT" | grep -q 'every STEP line is DONE or ABANDONED'; is "$P every STEP DONE: exit 0"
  full; st "$F" done 1; st "$F" abandon; st "$F" stop-check; [ "$RC" -eq 0 ]; is "$P DONE and ABANDONED only: exit 0"
  full; st "$F" hold 2 user paused; st "$F" stop-check
  [ "$RC" -eq 0 ] && printf '%s' "$OUT" | grep -q 'paused on a HOLD'; is "$P an allowed HOLD on one line pauses the whole file"
  full; printf 'STEP 1 digest : DONE\nSTEP 2 run : HOLD (waiting for the user to decide)\n' > "$F"; st "$F" stop-check
  [ "$RC" -eq 1 ] && printf '%s' "$OUT" | grep -q 'STEP 2 run : HOLD (waiting for the user to decide)'; is "$P a HOLD on a reason not on the list is open like PENDING"
  printf 'STEP 1 digest : DONE\nSTEP 2 run : WORKING\n' > "$F"; st "$F" stop-check; [ "$RC" -eq 1 ]; is "$P a state word written in by hand is open"
  printf ' - step 1 digest : done (note)\n1. STEP 2 run: Abandoned\n' > "$F"; st "$F" stop-check; [ "$RC" -eq 0 ]; is "$P bullets, numbers, case and notes are read as the flips read them"
  printf 'STEP 2 run : HOLD (stack: the api does not answer)\n' > "$F"; st "$F" stop-check; [ "$RC" -eq 1 ]; is "$P a free stack: HOLD with no log is open"
  printf '2026-11-18T07:00:00.000Z health exit 1\n' > "$D/ground-check.log"; st "$F" stop-check; [ "$RC" -eq 0 ]; is "$P and pauses beside a failed ground check"
  rm -f "$D/ground-check.log"
  printf 'NOTES: nothing here\n' > "$F"; st "$F" stop-check; [ "$RC" -eq 0 ]; is "$P a file with no STEP lines holds nothing open"
  st "$F" stop-check extra; [ "$RC" -eq 2 ]; is "$P stop-check takes no argument"
  st "$T/no-such-file" stop-check; [ "$RC" -eq 3 ]; is "$P no state file: exit 3"
  D=$(mktemp -d "$T/case.XXXXXX"); F="$D/other-skill-state.md"; printf 'STEP 1 digest : PENDING\n' > "$F"; st "$F" stop-check
  [ "$RC" -eq 1 ] && printf '%s' "$OUT" | grep -q 'the other-skill run is mid-run'; is "$P another skill's file is named for its skill"
  retest; st "$F" done 0; st "$F" stop-check
  [ "$RC" -eq 1 ] && printf '%s' "$OUT" | grep -q '^STEP 1 code check and scope : PENDING$'; is "$P a re-test's open steps are listed"
  st "$F" hold 1 full run recommended; st "$F" stop-check; [ "$RC" -eq 0 ]; is "$P a re-test on HOLD (full run recommended) may stop"
done

if [ "$fails" -eq 0 ]; then echo "all passed"; exit 0; fi
echo "$fails failed"; exit 1
