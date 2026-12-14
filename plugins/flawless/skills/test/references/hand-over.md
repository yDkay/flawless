<!-- Generated from shared/references/hand-over.md by tools/sync.mjs. Edit the source, not this copy. -->
# Handing a file over

The one rule for showing the user a file they take somewhere else: the
card, and the line that copies the file.

## Which files

Three kinds, and no others:

- the one bugfix prompt file of `fixChain=handed-over`;
- the mp4 that `/flawless:bug-video` delivers;
- the mp4 that `/flawless:pass-video` delivers.

Never the record, the comments (the message prints them), the group
bugfix prompts of `fixChain=local` (each goes to its fix session by its
launch line and card), or a run's working files.

## How

Whichever session shows such a file to the user hands it over in up to
three parts. Leads and subagents never do any of them.

1. **The folder**, so the card opens in the desktop app: only when the
   card tool is there (part 2), and the session has the app's folder
   tool, `mcp__ccd_directory__request_directory` (when it is deferred,
   load it with ToolSearch `select:mcp__ccd_directory__request_directory`;
   when that loads nothing, there is no such tool). One call, before the
   card, `path` the absolute path of the ticket folder that holds the
   file, `<home>/tickets/<TICKET>`: exactly that folder, never the QA
   home, a parent of it, or any other path. Once per ticket folder in a
   session: whatever the tool answers (granted, refused, an error), go
   on with the card, say nothing about it, and never ask for that folder
   again in the session.
2. **The card.** SendUserFile with the file, `display: attach`,
   `status: normal`. When it is deferred, load it with
   ToolSearch `select:SendUserFile`; when that loads nothing, there is no
   card.
3. **The copy line**, on macOS only (the system prompt's platform is
   `darwin`), with or without the card. Per file, a short label that names
   the file, then one fenced block tagged `bash` that holds exactly one
   line, so the desktop app gives each its own Run button:

   ````markdown
   Copy <the file's name>, to paste with Cmd+V:

   ```bash
   sh "<this skill's folder>/scripts/copy-file.sh" '<the file's absolute path>'
   ```
   ````

   Both paths are written out in full, never through a variable. Leave the line out when either path holds a `'`, a `"`, a
   backslash or a newline. The session never runs this line: it is the
   user's, to run when they want, as often as they want, and it replaces
   what the clipboard held with that one file.

## In a card run

A run that a `/flawless:test` card started also names its hand-over files
to the ticket's home, which hands them over there too: the `Cards:` line
of its Finished and Done reports (its SKILL.md, Who you work for), the
absolute path of each, separated by `; `. No such file, no line.
