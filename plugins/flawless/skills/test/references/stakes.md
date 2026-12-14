# High-stakes folders

The judge reads them from the `## Stakes` section of the project's `notes.md` (the loader's `where` prints its path). Nobody else's list is used, and the judge never guesses stakes from folder names. With no config, no notes file, or nothing under `## Stakes`, the card says "no stakes list" and the pick comes from size and reach alone.

## What they change

When a branch changes behavior in a file under one of these folders, and that file can cause the folder's costly failure (it writes, migrates, sends, charges, or checks a permission), the judge recommends the full `/flawless:heavy-test` run, never `/flawless:lite-test`. A folder that is only touched (imports, types, renames, comments, formatting, tests, a call swapped for one that returns the same thing) is no hit and counts for nothing. The full run reads the same section from the notes, so its digest knows where a wrong call costs the most.

## How to write them

One entry per line under the heading, which is exactly `## Stakes`: a list item (`-`, `*`, or `1.`) or a table row that names a folder path relative to the repo root in backticks, with why a wrong call there costs a lot. The folder is the first backticked text on the line that contains a `/`, so write a top-level folder with its slash (`migrations/`); other backticked words on the line are ignored. A list item that names no folder this way is skipped with a warning.

```markdown
## Stakes
- `src/billing/`: money moves here; a wrong charge cannot be taken back.
- `src/auth/`: accounts and sessions.
- `src/permissions/`: who can see or change what.
- `db/migrations/`: data loss is not recoverable.
- `src/mailer/`: emails leave the app; a wrong send cannot be taken back.
```

The same entries as a table also work:

```markdown
## Stakes
| Folder | Why a wrong call costs a lot |
|---|---|
| `src/billing/` | Money moves here. |
```

Rules, which `scripts/signals.sh` warns about when they are broken:

- **Plain folder paths, no wildcards.** A path matches a file when the file's path is the path itself or starts with the path plus `/`, so `src/auth` never matches `src/auth-legacy/`. A leading `./` or `/` and a trailing `/` are ignored.
- **No test folder.** Tests do not change what the app does.
- **No entry inside another entry's folder.** Its files would be listed twice.
- **A folder whose path says `migration`** also feeds the new-migration check: a re-test whose delta adds a file there gets a rework heads-up.

## Which folders belong

Folders where a wrong severity or a wrong blame costs the most: money, sign-in and sessions, permissions, data migrations, legal records, and anything that leaves the app and cannot be taken back (emails, payments, documents sent to a third party). Name the failure on each line ("data loss is not recoverable"), since the judge checks whether the changed code can cause that failure. Keep the list short, and prefer the folder that does the risky thing over the hub around it. Remove a folder that keeps sending small changes to the full run, and add one when a wrong call there would cost a lot. Write or edit the section by hand at any time.
