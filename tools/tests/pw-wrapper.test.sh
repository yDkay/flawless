#!/bin/sh
# Tests the run's browser wrapper (shared/scripts/pw-wrapper.sh) with a stand-in CLI behind a launcher, as
# `npx playwright cli` is: no browser, no Playwright.
#
#   sh tools/tests/pw-wrapper.test.sh --self-test
set -u
[ "${1:-}" = --self-test ] || { echo "usage: pw-wrapper.test.sh --self-test" >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d) || exit 2
fail=0
is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (got $2, want $3)"; fail=1; fi; }
mkdir "$t/.playwright"; cp "$here/../../shared/scripts/pw-wrapper.sh" "$t/pw"
printf "CLI='sh ./launcher'\n" > "$t/.playwright/pw.env"
# The launcher starts the CLI as its child. `hang` first leaves a session in a group of its own, as the real CLI does.
cat > "$t/launcher" <<'EOF'
sh ./cli "$@"
exit $?
EOF
cat > "$t/cli" <<'EOF'
case $1 in
  hang) perl -e 'setpgrp(0, 0); exec @ARGV' sh -c 'sleep 4; echo > session-stayed' >/dev/null 2>&1 & sleep 3; echo > "cli-ran-on$2"; sleep 5 ;;
  *) echo "$*"; exit 3 ;;
esac
EOF
at=$(date +%s)
said=$(PW_TIMEOUT=1 sh "$t/pw" hang 2>&1); got=$?
took=$(( $(date +%s) - at ))
is 'a command behind a launcher that hangs is killed at its limit' "$got" 142
is '   and whoever reads its output gets the end of it then' "$([ "$took" -le 5 ] && echo yes || echo "$took s")" yes
case "$said" in 'pw: TIMEOUT after 1s'*) ok=yes;; *) ok=$said;; esac
is '   with the line that says so' "$ok" yes
said=$(sh "$t/pw" two 'a  b' 2>&1); is "any other exit is the CLI's own, with its output" "$?$said" '3two a  b'
sh "$here/../../shared/scripts/qa-wait.sh" 1 "sh '$t/pw' hang -in-a-wait" >/dev/null
sleep 5
is 'a command in a qa-wait.sh check is gone once the wait hit its bound' "$(ls "$t" | grep in-a-wait)" ''
is 'the CLI behind the launcher is gone' "$(ls "$t" | grep -x cli-ran-on)" ''
is '   the session it keeps open, in a group of its own, stays' "$(ls "$t" | grep session-stayed)" session-stayed
rm -rf "$t"
[ $fail = 0 ] && echo 'all passed'
exit $fail
