# Working on Flawless

Read `docs/MAINTAINING.md` before you change anything. These are the parts that go wrong most:

- **Edit `shared/`, never a copy.** Then run `node tools/sync.mjs` and commit sources and copies together.
- **This checkout may be live.** Added as a marketplace, it is read in place, so an edit here reaches running QA sessions. Work in a worktree.
- **Test before a commit:** `node tools/test.mjs`, with `--browser` when browser code changed. It is slow: run its parts side by side with `--only <name>`. Also run it on Node 20, and on an older git when the code reads git output. Ubuntu, where CI runs too, refuses a commit with no identity.
- **Never give a script the real QA home (`~/qa`),** a repro or an old test included. Some empty the folder they are given. Use a scratch copy.
- **`SKILL.md` and `references/` are code a model runs.** Use the fewest words that carry the rule, and look for another text that now says otherwise.
- **The repo is public.** No name, ticket, host or path from a real project, in files or commit messages.
- **No version bump, tag or release** unless the owner asks for that version. Release-note lines wait outside the repo until then.
- **No em dashes,** in anything.
