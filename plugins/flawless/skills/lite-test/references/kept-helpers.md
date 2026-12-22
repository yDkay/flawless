<!-- Generated from shared/references/kept-helpers.md by tools/sync.mjs. Edit the source, not this copy. -->
# Kept helpers: the project's page helpers, kept between runs

Read in full by whoever keeps a run's helpers at its end: heavy-test's keeper subagent (step 4), or lite-test's own session (step 6). The start of a run needs only the one command its step file gives.

A run's browser subagents share their helpers in `<run folder>/lib/` (`references/run-helpers.md`). Without more, those helpers die with the run, and the next run writes them again: runs on one project kept writing the same request listener and dialog finder. So each project keeps a library of checked helpers in its home, `<home>/helpers/page/`, the `pageHelpers` path of the loader's `where`. Runs start from it, check it, and add to it on their own. It is local, like `notes.md`, and never goes in the repo. A new project's library starts from `/flawless:setup`'s warm-up, which keeps the starter helpers Flawless ships (dialogs, notifications, page errors, requests, tables, tabs, list options, a screenshot), fitted to the app and checked on it.

`<skill dir>` below is the skill folder (heavy-test's `SKILL DIR` line, or lite-test's `<skill>`), written out in full in every command. Run every command from the repo root.

## The kept format

One helper per file, `<name>.js`, in `run-helpers.md`'s format, plus two things: the header ends with when it last worked, and the file ends with its self-check.

```js
// readSubmitted(page): the rows of the Submitted table as {title, amount, status} texts, [] when empty, null when absent (5 s). Touches: src/pages/expenses.js. Checked on 271f771 (2026-11-07).
const readSubmitted = async (page) => {
  ...
};
// check: const rows = await readSubmitted(page);
// check: if (!Array.isArray(rows)) throw new Error('no Submitted table on the ready page');
// check: return `${rows.length} rows`;
```

- **The header.** `// <name>(<arguments>): <what it does>. Touches: <...>. Checked on <sha> (<YYYY-MM-DD>).` The end-of-run step writes the `Checked on` part; a helper written by hand ends with `Not checked yet.` instead.
- **Touches** names the source files or folders the helper reads (`src/pages/expenses.js`, `app/components/Editor/`), so the end-of-run step can tell whether the branch changed its screen. A helper that works on every screen starts it with `any` (`any dialog`, `any page`, `any table`). A route or a screen's name alone is not enough: look the files up at the recorded sha (`git show <sha>:<file>`, `git grep`).
- **The self-check**, the `// check:` lines at the end, is the inside of an `async page => {}` function. It runs on the app's ready page, signed in as the config's default user, before any item of the run, so a helper of a screen that user cannot open fails its check: keep only helpers whose screen the default user reaches. It calls the helper, returns a short text of what it found, a count or a label (`4 rows`, `fields: Used, Limit, Left`) and never a record's values, since the text goes to the run's log, and throws when the helper does not work. It only reads: it never saves, sends, deletes, or submits anything, and types only into a field it leaves unsaved. It may add an element of its own to the page to read (a test dialog, a table) when the ready page has none, and removes it before it returns. It never opens a native alert, confirm or prompt: the Playwright CLI ends a script on one, so the check gives no answer and the helper is off. It may go to another screen; the check brings the page back. It takes under 20 seconds. A helper of plain values checks itself on a value of its own: `if (toCents('$1,234.50') !== 123450) throw new Error('wrong cents');`.
- **No data.** No email, phone number, name of a person, id, record title, data prefix, seeded user's id, or host. A helper of a screen takes what varies as arguments; a URL is built from `new URL(page.url()).origin`. Text the app itself shows (a heading, a label, an empty-state line) is fine.
- **Taken back.** A starter Flawless shipped with a fault that can turn a verdict, the 1.0.0 `watchNotices` (it kept a notice that stays on the page only with its first text, and recorded hidden text), is refused as test data is: `check` keeps it off, `keep` drops it, `lint` names it, `page-script.mjs module` refuses it (`RETIRED`), and the clip runner gives a script built with it a `SCRIPT ERROR`. The user's yes to Warm up again in `/flawless:setup` (`kept-helpers.mjs warmup --again`) puts the new one in its place. Only the shipped code is known: a copy a run changed or renamed is not.
- **No faked answers.** A helper never answers a request itself (`route.fulfill`), in its code or its check: a run would test a stand-in, and a clip would show what the app did not do. A helper that holds a request lets it go on later with `route.fallback()` or `route.continue()`. `check`, `keep` and `lint` refuse one, and so does the builder that pastes kept helpers into clip and replay scripts (`page-script.mjs module`).

`node "<skill dir>/scripts/kept-helpers.mjs" lint <file or folder>` runs the static checks on files written by hand.

## At the start of a run

```bash
node "<skill dir>/scripts/kept-helpers.mjs" check "<run folder>"
```

Bash timeout 600000. With a library, it signs in as the default user in one browser of its own (`helpers-check`, closed when it ends), waits for the ready page, runs every self-check, and copies each helper that passed into `lib/`, where `list` and the `LIB:` lines show it like any other. A helper whose check fails, or that calls one that failed, is off for this run: it stays out of `lib/`, so no item leans on it. When the check cannot run at all (the sign-in, the browser or the ready page fails), every helper is `not checked` and off. It prints one line per helper (`ok`, `OFF`, `not checked`) and a last `kept helpers:` line, writes the same to `<run folder>/helpers.log`, and lists every helper's outcome in `lib/.kept`, which marks the kept ones for the end. It never stops a run, and it never fails one: exit 0 (2 only for a usage error). A second `check` on the same run folder changes nothing. Without a library it prints `kept helpers: none` and opens no browser.

## At the end: the keeper

The keeper gives the run's new generic helpers back to the library and lets the library drop what stopped working. It runs after the audit or the re-runs, before the run's record is written.

1. **What may be kept:**
   `node "<skill dir>/scripts/kept-helpers.mjs" candidates "<run folder>" --base <base sha> --sha <sha>`.
   It prints a line per new `lib/` helper (`may be kept`, with the scripts that used it, or `not kept` and why: replaced, holds test data, touches a file this branch changes), a line per snippet file (`<label>-*.snippet`, with the scripts that pasted it and the names it declares), and the kept helpers that failed the start check.
2. **Pick.** Keep a helper only when it is generic: it finds, waits, or collects; it holds no test data and no value of one item; it would help a run of another branch of this app. A `may be kept` line is a candidate. A name a snippet declares is one only when it is a helper of that kind (a value reader, a row collector, a converter like `toCents`), never a setup step of one item (`setNellLimit`, `addExpense` with a case's values), the run's log, its data, or its prefix. A kept helper that failed the start check and that the run fixed is a candidate in its fixed version, the `lib/` helper whose header says `Replaces <name>`. At most 10.
3. **Write each one** to `<run folder>/keep/<name>.js` in the kept format, with no `Checked on` (keep adds it):
   - from `lib/`, its file as it is, with Touches naming files where it names a screen or a route, and its `// check:` lines added;
   - from a snippet, rewritten as a plain function of `page` under its own name: what it took from the script (`page`, a base URL, a log) becomes an argument or goes, and its header is written as `run-helpers.md` says.
   Never change what a helper finds or how it waits, and never write one that judges (`run-helpers.md`, Helpers never judge).
4. **Keep:**
   `node "<skill dir>/scripts/kept-helpers.mjs" keep "<run folder>" --base <base sha> --sha <sha>`,
   Bash timeout 600000. It checks each candidate's file again (the format, test data, the branch's changed files, the helpers it calls), runs the self-checks of the ones that pass in a browser of its own on the ready page, and adds those whose check passes now, in order of use, at most 10, with the library kept within 600 lines. It stamps the kept helpers that passed this run's start check with `Checked on <sha>`, and drops the ones that failed it, moved to `helpers/page-dropped/`, except one that touches a file this branch changes (other branches still have that screen) or that another run changed since. A helper that calls a dropped one is dropped too. It prints one line per outcome (`added`, `held back`, `dropped`, `kept`, `left as it is`) and a last `Page helpers:` line, also in `helpers.log`. Exit 0, or 2 for a usage error, which you fix and run again; on `locked by another run`, wait a minute and run it again, at most twice, then report that line.
5. **The record.** The run's record gets a `## Page helpers` section: the `keep` lines, the `Page helpers:` line last. Nothing about helpers goes in a bug or pass comment, a bugfix prompt, or the final message.

A step 0 or a big-run stop that ends a run before its browsers ran has nothing to keep. A run whose `check` never ran (no `lib/.kept`) can still add helpers; it drops none.

## When heavy-test sends you as the keeper

You are a subagent of the step 4 lead, sent with `SKILL DIR`, `REPO`, `RUN FOLDER`, `BASE SHA`, `HEAD` (the run's sha), and `AGENTS FILE` lines. In the steps above, `<skill dir>` is your `SKILL DIR`, `<run folder>` your `RUN FOLDER`, `<base sha>` your `BASE SHA` and `<sha>` your `HEAD`; run every command from your `REPO`. Read `<skill dir>/references/run-helpers.md` too, then `<skill dir>/references/commands.md`, before your first command. Do steps 1 to 4 above. You only read code, write in `<run folder>/keep/`, and run the three commands; you change nothing else, and never edit `lib/` or the library by hand.

Write what you read and ran to your agents file: each candidate with your pick and why in one line, and the commands' output. Then, after a line that reads exactly `RETURN`, the return block, as plain lines without the fence shown here:

```
PAGE HELPERS:
<every line keep printed, the Page helpers: line last; or one line saying why keep did not run>
FILE: <your agents file>
```

Then touch `<run folder>/agents/final-keeper.done` (with your dispatch's `-r<j>` when it has one) and reply with only the `FILE:` line. When the agents file cannot be written, touch the marker and reply with the whole return instead. Never send a helper of your own in the background.
