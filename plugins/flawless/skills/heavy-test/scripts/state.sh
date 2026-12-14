#!/bin/sh
# Generated from shared/scripts/state.sh by tools/sync.mjs. Edit the source, not this copy.
# Flip the STEP lines of a pipeline state file, then print the file.
# Portable: plain awk and a temporary file, no `sed -i`, so it behaves the same on macOS
# and Linux.
#
#   state.sh <file> done <steps>             PENDING or HOLD -> DONE
#   state.sh <file> hold <step> <reason>     PENDING or HOLD -> HOLD (<reason>)
#   state.sh <file> resume <steps>           HOLD -> PENDING
#   state.sh <file> pending <steps>          DONE or HOLD -> PENDING (a restart)
#   state.sh <file> abandon                  every PENDING and HOLD -> ABANDONED
#   state.sh <file> set <steps> <state>      any -> PENDING, DONE, ABANDONED or HOLD (<reason>)
#   state.sh <file> field <NAME> <value>     rewrite the `NAME: ...` line (added when missing)
#   state.sh <file> show                     print the file
#   state.sh <file> paused                   exit 0 when a STEP line is on a HOLD the list allows
#   state.sh <file> stop-check               before a turn ends: exit 0 when the run may stop, 1 when not
#   state.sh - reasons                       print the HOLD reasons the list allows (no file needed)
#
# A HOLD pauses the run for something only a person can do with their hands, never for a
# decision: a decision takes the skill's default and is recorded. So `hold` and `set` accept
# only the reasons in REASONS below (exactly, or anything after `stack: ` when a failed ground
# check stands behind it, stack_evidence), and refuse any other with exit 4, leaving the file as
# it was. `paused` and `stop-check` read the same list.
#
# <steps> is a step number, a comma list (`0,1`), or `all`. A STEP line is
# any line that starts (after an optional bullet or number) with `STEP <n>`,
# in any case, the same lines `stop-check` reads, and its state is the text after
# its first colon, so the line
#   STEP 2 run    : PENDING
# becomes `STEP 2 run    : DONE`. The reason may hold any character except a
# newline; quote it for the shell.
#
# `stop-check` is the check a skill runs before it ends a turn mid-run (it took over from a Stop
# hook, which the plugin directory does not allow). It exits 0, with one line, when every STEP line
# is DONE or ABANDONED, or a STEP line is on a HOLD the list allows; else it exits 1 and prints the
# unfinished steps and how to go on. It cannot see the session's background tasks: a turn that only
# waits for the skill's own subagents, workflow or a `qa-wait:` task may still end, and its text
# says so.
#
# Exit 0 when every named step is in the asked state afterwards (a step that
# already was counts), 1 when a named step has no STEP line or could not move
# (for example `resume` on a DONE line), 2 on a usage error, 3 when the file
# does not exist, 4 when a HOLD reason is not on the list. The file is printed
# in every case but 2, 3 and 4, so a flip that matched nothing is seen at once.
set -u

usage() { grep '^#   state.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# The pauses a person ends with their hands. `stack: <...>` is the stack down after its
# repairs (the failing check, or the Known failures row whose fix is the user's); the rest
# name a git, tool, config or input state the run must not change itself. The skill's
# SKILL.md and references/retest.md name these reasons: change them together.
REASONS='branch changed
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
stack: head not served
stack: <the failing check, or the Known failures row>'

allowed_reason() {
  case "$1" in
    'stack: <'*) return 1 ;;
  esac
  printf '%s\n' "$REASONS" | grep -qxF -- "$1" && return 0
  case "$1" in
    'stack: '?*) return 0 ;;
  esac
  return 1
}

# A free `stack: <...>` reason needs the ground check's own record: ground-check.log next to the
# state file (the loader appends `<time> health|smoke exit <n>` to it when QA_GROUND_LOG names it,
# references/stack.md), where the newest health line or the newest smoke line is a failed check
# (health can fail on a piece while smoke still passes). Setting the HOLD also needs the file
# written in the last 30 minutes; `paused` needs only the failed line. A choice dressed as a stack
# problem has no such line.
stack_failed() {
  g="$(dirname "$file")/ground-check.log"
  [ -f "$g" ] || return 1
  for c in health smoke; do
    grep -E " $c exit [0-9]+\$" "$g" | tail -n 1 | grep -qE ' exit [1-9][0-9]*$' && return 0
  done
  return 1
}
stack_evidence() {
  stack_failed && [ -n "$(find "$(dirname "$file")/ground-check.log" -mmin -30 2>/dev/null)" ]
}

# A HOLD already on a line pauses only on an allowed reason; a free `stack:` one only while the
# ground check's record still shows the failure (no age limit: the user may answer hours later).
pause_ok() {
  allowed_reason "$1" || return 1
  case "$1" in
    'stack: rebuild for the head'|'stack: head not served') return 0 ;;
    'stack: '*) stack_failed; return ;;
  esac
  return 0
}

check_hold() {
  allowed_reason "$1" || refuse_reason "$1"
  case "$1" in
    'stack: rebuild for the head'|'stack: head not served') ;;
    'stack: '*)
      stack_evidence || {
        printf 'state.sh: "%s" needs a failed ground check from the last 30 minutes in %s: run the ground check of references/stack.md (with QA_GROUND_LOG set) first. A stack that passes it is up, and what remains is a choice, which never pauses the run.\n' "$1" "$(dirname "$file")/ground-check.log" >&2
        exit 4
      } ;;
  esac
}

refuse_reason() {
  printf 'state.sh: "%s" is not a pause this skill allows. A decision never pauses the run: take the default (do it on the dev data, stand in for an outside service, or mark the item ⬜), record it, and carry on. The allowed reasons:\n%s\n' "$1" "$REASONS" >&2
  exit 4
}

# exit 0 when a STEP line is on a HOLD whose reason pause_ok allows
is_paused() {
  # the reason inside each HOLD ( ) of a STEP line, the lines the awk below flips
  found=$(grep -iE '^[[:space:]]*([-*]|[0-9]+\.)?[[:space:]]*STEP[[:space:]]+[0-9]+[^:]*:[[:space:]]*HOLD[[:space:]]*\(' "$file" \
    | sed -e 's/^[^:]*:[[:space:]]*[Hh][Oo][Ll][Dd][[:space:]]*(//' -e 's/)[[:space:]]*$//' \
    | while IFS= read -r r; do if pause_ok "$r"; then echo yes; break; fi; done)
  [ "$found" = yes ]
}

file=${1:-}
cmd=${2:-}
[ -n "$file" ] && [ -n "$cmd" ] || usage
# the list needs no state file: a lead, which has none, reads it as `state.sh - reasons`
[ "$cmd" = reasons ] && { printf '%s\n' "$REASONS"; exit 0; }
[ -f "$file" ] || { echo "state.sh: no state file at $file" >&2; exit 3; }
shift 2

steps=""; target=""; reason=""; fname=""; fvalue=""
case "$cmd" in
  show) cat "$file"; exit 0 ;;
  paused) is_paused; exit ;;
  stop-check)
    [ $# -eq 0 ] || usage
    re='^[[:space:]]*([-*]|[0-9]+\.)?[[:space:]]*STEP[[:space:]]+[0-9]+[^:]*:[[:space:]]*'
    if ! grep -qiE "$re" "$file"; then
      echo "stop-check: no STEP lines in $file, so nothing holds the turn open."; exit 0
    fi
    if is_paused; then
      echo "stop-check: paused on a HOLD the list allows. End the turn once you have asked the user."; exit 0
    fi
    open=$(grep -iE "$re" "$file" | grep -viE "${re}(DONE|ABANDONED)")
    if [ -z "$open" ]; then
      echo "stop-check: every STEP line is DONE or ABANDONED. The run may end."; exit 0
    fi
    skill=$(basename "$file"); skill=${skill%-state.md}
    printf 'stop-check: the %s run is mid-run: %s still lists unfinished steps:\n%s\n' "$skill" "$file" "$open"
    cat <<'MSG'
Do not end the turn, unless it only waits for your own step lead, subagents, workflow, or a qa-wait: task that is still running (the harness wakes you; never poll).
Flip finished steps with `state.sh <file> done <n>`, then go on: resume the PENDING step you are inside (a qa-wait task, a step lead that returned, a retest item) where you left it, or, if no step is in progress, start the next PENDING step: in a full run by sending its lead as the Leads section of SKILL.md says, in a re-test by the next step of references/retest.md. Never restart a step already in progress from its beginning. Blocked items do not stop the run: record them and carry on to the final report.
A decision never pauses the run: take the skill default, record it, carry on. Only something the user must do with their hands pauses it: `state.sh <file> hold <n> <reason>` on a reason `state.sh - reasons` lists, ask them in one message with their exact steps, then end the turn. A HOLD on any other reason is no pause: `state.sh <file> resume <n>` and carry on.
If the user has interrupted or redirected you since the run started (an answer to your own question is neither), run no QA step unasked: hold the current step with the reason user paused, ask in one line whether to resume or abandon, then end the turn. Only if the user has abandoned the run: `state.sh <file> abandon`, then end the turn.
MSG
    exit 1 ;;
  done|resume|pending)
    [ $# -eq 1 ] || usage; steps=$1 ;;
  abandon)
    [ $# -eq 0 ] || usage; steps=all ;;
  hold)
    [ $# -ge 2 ] || usage; steps=$1; shift; reason=$*
    reason=$(printf '%s' "$reason" | tr '\n\r' '  ')
    [ -n "$reason" ] || usage
    check_hold "$reason" ;;
  set)
    [ $# -ge 2 ] || usage; steps=$1; shift; target=$*
    case "$target" in
      PENDING|DONE|ABANDONED) ;;
      "HOLD ("*")")
        r=${target#HOLD (}; r=${r%)}
        check_hold "$r" ;;
      *) echo "state.sh: a state is PENDING, DONE, ABANDONED or HOLD (<reason>)" >&2; exit 2 ;;
    esac ;;
  field)
    [ $# -ge 2 ] || usage; fname=$1; shift; fvalue=$*
    case "$fname" in ''|*[!A-Za-z0-9_\ -]*) usage ;; esac
    case "$fname" in STEP*) echo "state.sh: use done, hold, resume, pending or set for STEP lines" >&2; exit 2 ;; esac ;;
  *) usage ;;
esac
case "$steps" in ''|all) ;; *[!0-9,]*) usage ;; esac

dir=$(dirname "$file")
tmp=$(mktemp "$dir/.state.XXXXXX") || exit 2

# Values reach awk through the environment, so backslashes and quotes in a
# reason or a field value are kept as typed.
ST_CMD=$cmd ST_STEPS=$steps ST_TARGET=$target ST_REASON=$reason \
ST_FNAME=$fname ST_FVALUE=$fvalue \
awk '
function trim(s) { sub(/^[ \t]+/, "", s); sub(/[ \t]+$/, "", s); return s }
function wanted(n,   i, k, parts) {
  if (ENVIRON["ST_STEPS"] == "all") return 1
  k = split(ENVIRON["ST_STEPS"], parts, ",")
  for (i = 1; i <= k; i++) if (parts[i] != "" && parts[i] + 0 == n + 0) return 1
  return 0
}
BEGIN {
  cmd = ENVIRON["ST_CMD"]
  if (cmd == "field") {
    fname = ENVIRON["ST_FNAME"]; fseen = 0
  } else if (ENVIRON["ST_STEPS"] != "all") {
    nw = split(ENVIRON["ST_STEPS"], want, ",")
    for (i = 1; i <= nw; i++) if (want[i] != "") { asked[want[i] + 0] = 1 }
  }
  bad = 0; nseen = 0
}
{
  line = $0
  if (cmd == "field") {
    head = line; sub(/:.*/, "", head)
    if (index(line, ":") > 0 && trim(head) == fname && !fseen) {
      print fname ": " ENVIRON["ST_FVALUE"]; fseen = 1; next
    }
    print line; next
  }
  # any case, as `stop-check` reads them, so every line it reports as open can be flipped
  uline = toupper(line)
  if (match(uline, /^[ \t]*([-*]|[0-9]+\.)?[ \t]*STEP[ \t]+[0-9]+/) && index(line, ":") > 0) {
    num = substr(uline, RSTART, RLENGTH); sub(/.*STEP[ \t]+/, "", num); num = num + 0
    if (!wanted(num)) { print line; next }
    if (!(num in seen)) nseen++
    seen[num] = 1
    c = index(line, ":")
    prefix = substr(line, 1, c - 1)
    state = trim(substr(line, c + 1))
    up = toupper(state)
    # every state is read by its first word, as `stop-check` reads PENDING, so a line that carries a
    # note (`PENDING (chain 2 out)`) still flips
    pend = (up ~ /^PENDING/); hold = (up ~ /^HOLD/); done = (up ~ /^DONE/); aband = (up ~ /^ABANDONED/)
    new = ""
    if (cmd == "done") {
      if (pend || hold) new = "DONE"; else if (!done) { bad = 1; print "state.sh: STEP " num " is " state ", not PENDING or HOLD" > "/dev/stderr" }
    } else if (cmd == "hold") {
      if (pend || hold) new = "HOLD (" ENVIRON["ST_REASON"] ")"; else { bad = 1; print "state.sh: STEP " num " is " state ", not PENDING or HOLD" > "/dev/stderr" }
    } else if (cmd == "resume") {
      if (hold) new = "PENDING"; else if (!pend) { bad = 1; print "state.sh: STEP " num " is " state ", not HOLD" > "/dev/stderr" }
    } else if (cmd == "pending") {
      if (done || hold) new = "PENDING"; else if (!pend) { bad = 1; print "state.sh: STEP " num " is " state ", not DONE or HOLD" > "/dev/stderr" }
    } else if (cmd == "abandon") {
      if (pend || hold) new = "ABANDONED"
    } else if (cmd == "set") {
      new = ENVIRON["ST_TARGET"]
    }
    if (new != "") { print prefix ": " new } else { print line }
    next
  }
  print line
}
END {
  if (cmd == "field") {
    if (!fseen) print fname ": " ENVIRON["ST_FVALUE"]
    exit 0
  }
  if (ENVIRON["ST_STEPS"] != "all") {
    for (n in asked) if (!(n in seen)) { bad = 1; print "state.sh: no STEP " n " line in the file" > "/dev/stderr" }
  } else if (nseen == 0) {
    bad = 1; print "state.sh: no STEP lines in the file" > "/dev/stderr"
  }
  exit bad
}
' "$file" > "$tmp"
rc=$?
if [ "$rc" -gt 1 ]; then rm -f "$tmp"; echo "state.sh: awk failed" >&2; exit 2; fi
# copy back rather than move, so the file keeps its mode and inode
cat "$tmp" > "$file" || { rm -f "$tmp"; exit 2; }
rm -f "$tmp"
cat "$file"
exit "$rc"
