#!/bin/sh
# Generated from shared/scripts/pw-wrapper.sh by tools/sync.mjs. Edit the source, not this copy.
# The run's browser wrapper. make-pw.sh (heavy-test) and run-folder.mjs (lite-test) copy it into a run
# folder as `pw`: the project's Playwright CLI, run from that folder so everything it writes lands
# there whatever the caller's directory is, and killed after PW_TIMEOUT seconds (300 when unset)
# with exit 142 and one line saying so. The kill takes the command's whole process group, so a CLI behind a
# launcher (`npx playwright cli`) ends too; the browser session the CLI keeps open has a group of its own and
# stays. Any other exit is the CLI's own. Needs perl for its timer (macOS and the common Linux distributions
# ship it).
#
# The command comes from `.playwright/pw.env` beside it, which the writer fills in shell syntax:
#   CLI='<the Playwright CLI command, as the loader's where prints it>'
#   TIMEOUT_HELP='<what to do after a timeout, in the skill's own words>'
# CLI is a shell string (the loader quotes a path that holds spaces), so it is run with `sh -c`.
cd "$(dirname "$0")" || exit 1
[ -f .playwright/pw.env ] || { echo "pw: no .playwright/pw.env beside this wrapper; prepare the run folder again" >&2; exit 1; }
. ./.playwright/pw.env
[ -n "${CLI:-}" ] || { echo "pw: .playwright/pw.env names no CLI; prepare the run folder again" >&2; exit 1; }
t=${PW_TIMEOUT:-300}
case $t in ''|0|*[!0-9]*) t=300 ;; esac
perl -e '
  my $t = shift; my $pid = fork() // die "pw: fork failed: $!\n";
  if (!$pid) { setpgrp(0, 0); exec @ARGV or die "pw: cannot start the Playwright CLI: $!\n" }
  setpgrp($pid, $pid);
  $SIG{ALRM} = sub { kill "KILL", -$pid; waitpid $pid, 0; exit 142 };
  $SIG{TERM} = $SIG{INT} = $SIG{HUP} = sub { kill "KILL", -$pid; exit 143 };
  alarm $t; waitpid $pid, 0; exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
' "$t" sh -c "exec $CLI \"\$@\"" pw "$@"
s=$?
if [ "$s" -eq 142 ]; then
  echo "pw: TIMEOUT after ${t}s (PW_TIMEOUT=$t), the command was killed; ${TIMEOUT_HELP:-check the stack before the next command}" >&2
fi
exit "$s"
