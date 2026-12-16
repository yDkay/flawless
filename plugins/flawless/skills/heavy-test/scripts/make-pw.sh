#!/bin/sh
# Generated from shared/scripts/make-pw.sh by tools/sync.mjs. Edit the source, not this copy.
# Write a run folder's browser wrapper, `<run folder>/pw`, and prove it.
#
#   make-pw.sh <run folder>
#
# Run it from inside the checkout under test. The wrapper runs the project's
# Playwright CLI (the `cli` command the loader's `where` prints) from the run
# folder, so everything the CLI writes lands there whatever the caller's
# directory is, and kills any command still running after PW_TIMEOUT seconds
# (300 when unset) with exit 142 and one line saying so. It needs perl for
# its timer (macOS and the common Linux distributions ship it). The wrapper
# is a copy of pw-wrapper.sh next to this script, the one lite-test uses too;
# its command sits in `<run folder>/.playwright/pw.env`.
#
# It also writes `<run folder>/.playwright/cli.config.json`, which the CLI
# reads from the folder it runs in: every browser the wrapper opens gets the
# config's `browser.contextOptions` and every script of `browser.helpers` as
# an init script, the same two things the loader's own sign-in and smoke
# check use. So a browser needs no helper step of its own. Every page also
# gets the off-machine guard (`local-guard.cjs` next to this script, copied
# to `.playwright/` as an init page), the loader's own stop: a page that
# heads to a host that is not this machine, directly or through a
# redirect, is stopped before its request is sent, and the navigation
# fails with net::ERR_BLOCKED_BY_CLIENT; a page found on such a host
# anyway is replaced with a "Blocked" page.
#
# Prints the first line of `pw --help`; a first line that does not start
# with `playwright-cli` means the CLI is missing or too old. Exit 0 when the
# wrapper was written and answered, 1 when it did not answer as the CLI,
# 2 on a usage error or when the loader could not be read.
set -u
R=${1:-}
[ -n "$R" ] || { echo "usage: make-pw.sh <run folder>" >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
where=$(node "$here/qa-config.mjs" where) || { echo "make-pw: the loader could not be read" >&2; exit 2; }
ctx=$(node "$here/qa-config.mjs" get browser.contextOptions 2>/dev/null) || ctx='{}'
cli=$(printf '%s' "$where" | node -e '
let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
  try { const c = JSON.parse(s).cli; if (c) process.stdout.write(String(c)); } catch {}
});')
[ -n "$cli" ] || { echo "make-pw: the loader names no Playwright CLI (run /flawless:setup)" >&2; exit 2; }
mkdir -p "$R" "$R/state" "$R/traces" "$R/.playwright" || exit 2
R=$(cd "$R" && pwd) || exit 2
cp "$here/local-guard.cjs" "$R/.playwright/local-guard.cjs" || exit 2
WHERE=$where CTX=$ctx GUARD="$R/.playwright/local-guard.cjs" node -e '
const fs = require("fs");
let w = {}, ctx = {};
try { w = JSON.parse(process.env.WHERE); } catch {}
try { ctx = JSON.parse(process.env.CTX) || {}; } catch {}
const browser = { initPage: [process.env.GUARD] };
if (ctx && typeof ctx === "object" && Object.keys(ctx).length) browser.contextOptions = ctx;
const helpers = (Array.isArray(w.helpers) ? w.helpers : []).filter((h) => {
  if (fs.existsSync(h)) return true;
  process.stderr.write(`make-pw: page helper not found, left out: ${h}\n`);
  return false;
});
if (helpers.length) browser.initScript = helpers;
process.stdout.write(JSON.stringify({ browser }, null, 2) + "\n");
' > "$R/.playwright/cli.config.json" || exit 2

# The wrapper is the shared one (pw-wrapper.sh, the same file lite-test's run folders get); it
# reads the CLI command and the timeout advice from .playwright/pw.env. The command is a shell
# string (the loader quotes a path with spaces in it); keep it whole inside single quotes, each '
# written as '\''.
{
  printf "CLI='%s'\n" "$(printf '%s' "$cli" | sed "s/'/'\\\\''/g")"
  printf "TIMEOUT_HELP='%s'\n" "follow the pw TIMEOUT row of local-qa.md before the next command"
} > "$R/.playwright/pw.env" || exit 2
cp "$here/pw-wrapper.sh" "$R/pw" && chmod +x "$R/pw" || exit 2

first=$("$R/pw" --help 2>&1 | head -n 1)
echo "$first"
case "$first" in playwright-cli*) exit 0 ;; *) exit 1 ;; esac
