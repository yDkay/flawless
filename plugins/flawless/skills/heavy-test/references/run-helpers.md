<!-- Generated from shared/references/run-helpers.md by tools/sync.mjs. Edit the source, not this copy. -->
# Run helpers: the run's `lib/` folder and the script builder

Read in full by every browser subagent, after the browser section its run brief names.

Browser groups of one run used to write the same glue again and again: one run defined the same request listeners five times and the same screen navigator four times. So a run keeps its shared helpers in one folder, `<run folder>/lib/`, and every script file is built by one script, which pastes in the helpers it uses.

`<skill folder>` below is the skill folder your dispatch names (its `SKILL DIR` line, or the skill path), written out in full in every command.

## Building a script

Every script file you run with `run-code --filename` is built, never written whole with `cat >`. You write only the inside of the function, and the builder writes `async page => {`, then each `lib/` helper your parts call (and each helper those call), then your parts in the order you give them, then `}`, and checks the syntax:

```bash
node "<skill folder>/scripts/page-script.mjs" make "<run folder>" item-7.js - <<'EOF'
  const log = [];
  const d = await dialogNamed(page, 'Invite people');
  log.push('fields: ' + JSON.stringify(await d.getByRole('textbox').count()));
  return log.join('\n');
EOF
```

The script name is the one your browser section gives (`item-<n>.js`, `case-<n>.js`, `audit-item-<n>.js`, with `-r<j>` for a repeat), a plain file name in the run folder. The parts are files or `-` for the heredoc, once. A part of your own that several of your scripts share (your test data, your data prefix, a record you made) goes in a file of yours in the run folder, named after your label (`g1-data.snippet`, `c2-data.snippet`), and is given before the `-`.

It prints one line:

- `built item-7.js: lib dialogNamed; 1 part; syntax ok` (exit 0): run it.
- `SYNTAX ERROR item-7.js: <message> at line <i> of <part> (line <j> of item-7.js)` (exit 1): fix that part and build again.
- `NAME CLASH item-7.js: <name> is declared in <one> and in <other>` (exit 1): call the `lib/` helper instead of your own, or rename yours.

The built script holds every helper it uses, so it replays on its own, later and from another folder. When you read a built script (the run's scripts, in a re-run), start at its first `// ---- part:` line: the lines above it are `lib/` helpers, which the `LIB:` lines of your dispatch name.

## What goes in `lib/`

A helper goes in `lib/` when it holds no test data and no value of one item: finding a dialog, collecting the notifications a page shows, watching requests, going to a screen, reading a grid's rows. It takes what varies as arguments (a title, a path, the base URL). A record name, your data prefix, an id, an expected text, or an item number never goes in `lib/`: those stay in your own parts.

Before you write a helper, read your dispatch's `LIB:` lines and use one that fits. Another group may have added one since you were sent: `node "<skill folder>/scripts/page-script.mjs" list "<run folder>"` prints the current lines. When none fits and the helper is generic, add it instead of keeping it in a part of yours:

```bash
node "<skill folder>/scripts/page-script.mjs" add "<run folder>" <<'EOF'
// dialogNamed(page, title): the open dialog whose text holds title, once it shows (10 s). Touches: any dialog.
const dialogNamed = async (page, title) => {
  const d = page.getByRole('dialog').filter({ hasText: title });
  await d.waitFor({ timeout: 10000 });
  return d;
};
EOF
```

- **One helper per file.** The first line is its header, `// <name>(<arguments>): <what it does>. Touches: <the screens, routes or source files it reads>.`; then one top-level declaration of that name. The builder writes it to `lib/<name>.js`.
- **A helper only defines.** Nothing in it runs when a script loads: no listener added, no page action, no wait at the top. A watcher is a function the script calls (`watchRequests(page)`), which returns what it collects.
- **Never rewritten.** The builder never writes over a file in `lib/`, so two subagents adding at once never overwrite each other. `EXISTS lib/<name>.js` (exit 3) means one is there: use it as it is. Never edit, move, or delete a file in `lib/`, by any means.
- **A new version has a new name.** A helper that turns out wrong is fixed as a new one (`dialogNamedV2`), whose header says `Replaces dialogNamed: <why>`, and your agents file names it. The old one stays, since scripts already built hold it, and `list` marks it replaced.
- The builder refuses a helper with no header, with more than one name at its top, with a name another helper declares, or one that runs code when a script loads. Its line says why: fix the helper and add it again.

**Kept helpers.** Some `lib/` helpers come from the project's kept library: earlier runs wrote them, and this run checked each one on the ready page before it sent any browser. Their header ends with `Checked on <sha> (<date>)`. They are `lib/` helpers like the others, under the same rules: use them, never edit them, and fix one with a new version that says `Replaces <name>`. At the end of the run, a keeper may give your generic helpers back to that library for later runs, so a helper that would help another run belongs in `lib/`, through `add`, not in a snippet of yours.

## Helpers never judge

These rules keep a helper from changing what a run finds.

- **A helper finds, waits, and collects.** It returns what it found, or what the page showed. It never compares a value with what an item expects and never returns a pass or a fail: every check stays in your own part. A read that fails throws, or returns `null`, never a value that looks like a result (an empty list where the page could not be read), so your part can tell "none" from "could not look".
- **A helper is never patched to make an item pass.** A helper changed to look past a missing control, a wrong text, or an error hides the defect it should show.
- **A helper that fails on a screen the branch changed is first a sighting.** Its header's `Touches:` names what it reads; set that against the diff (`git diff --name-only <base sha>...<sha>`). When the branch changed that screen or those files, read the failure first as a possible change of behavior: it is the item's ❌ when the item claims that part of the screen, and otherwise an `Outside the checklist` line (what the helper looked for, what the screen showed), checked like any other. Then go on with the item through locators in your own part. A new version that fits the changed screen may follow, its header naming the change and the item where you saw it.
- **A helper that fails elsewhere** (a screen the branch did not touch, so the helper is wrong) is fixed as a new version, and your agents file names it.
- **In a blind re-run** (heavy-test's mode `audit`, lite-test's mode `rerun`), `lib/` helpers are yours to use, but before you mark a ❌ whose wrong value a `lib/` helper found or collected, or a ✅ that rests only on what one collected (a notice a watcher saw, or did not see), read that value once more in your own part without the helper (a locator, the page text, the request list), and your step log says how. The run may have used the same helper, and a fault in it would show in both runs.

