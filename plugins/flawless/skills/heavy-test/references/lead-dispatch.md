# The lead dispatch

Read by the orchestrator at step 0, before it sends the first lead, and
kept for every lead it sends; `SKILL.md`'s Leads section holds the rest
of the protocol (the ground check, the stack watch, waiting, the return,
the check, publishing). A lead reads `references/lead-brief.md`, which
says what each line below means for it.

**The lead type.** Every lead goes out as `flawless:lead`, the plugin's
agent file (`agents/lead.md` at the plugin root). It has no model of its
own, so it runs on the session's model like every other subagent, and
the general-purpose agent's tools; what it adds is a one-hour prompt
cache. A lead waits on its subagents for 5 to 60 minutes at a time, and
with the 5-minute cache a subagent gets otherwise, each wait made it
write its whole context again. When the Agent tool answers that no agent
type of that name exists (the skill was copied as a folder, without the
plugin), send that dispatch, and every later lead of the run, as
general-purpose, and say so to the user in one line, once: `Leads run as
general-purpose: this install has no flawless:lead agent.`

**Dispatch.** One lead per step, the Agent tool in the background,
`flawless:lead` (The lead type), no worktree, no `model`; description
`Step <n> lead for <TICKET>`, with ` (r<j>)` on a re-dispatch. Its prompt
is the line "Read `<skill dir>/references/lead-brief.md` in full first
and follow it, as the lead of step <n>.", then these lines, and nothing
of your own:

```text
STEP: <n> (digest, run, audit, or report)
SKILL DIR: <skill dir, absolute>
SWEEP: on or off
AUDIENCE: dev or qa; OPTIONS: <every option of references/audience.md as key=value, comma-separated>; DATA WRITES: <the state file's DATA WRITES line as it is when you send this lead: read-only, sandbox, or read-only (shared database: the config does not set data.sharedDatabase)>
REPO: <repo root>; BRANCH: <branch>; HEAD: <short sha now>; REMOTE: <remote>; BASE: <base> at merge base <base sha>< (base uncertain)>; WORKING TREE: clean or dirty, by step-0.md item 1's test on the files `<run folder>/tree-id.txt` lists (no `skip` line), never off the tree, then `(identity <run folder>/tree-id.txt)`
TICKET: <TICKET>< (child of <parent>)>< (ticket <id> found at step 1)>; TRACKER: <kind>, connected or not connected, or none; CODE HOST: <kind>, connected or not connected, or none
PR: #<number> <url> (<open, merged, or closed>), or none; ARGUMENT: <the skill's argument, or none>
PROJECT HOME: <project home>; NOTES: <notes path>; CONFIG: <config path>; PAGE: <the what-matters page's path> (match: <the saved match output's path>), or none
RUN FOLDER: <absolute path>
INPUTS: <the earlier steps' output files, by absolute path, or none>
STACK: up (checked at <time>), up (checked at <time>; ready page: <status> for <user>[: migration <name> not applied | : account], one per user, comma-separated) when stack.md's ready page bullet applies, down (<why>), or not needed; ALERTS: <run folder>/alerts.log
PLAYWRIGHT CLI: <the cli command> ok, missing, or missing, skipped by the user; HEADED: no, or yes when the user asked to watch
BROWSERS: <n>, the most headless browsers open at once
BLOCKED SO FAR: <step 4: the path of blocked.md, or none; other steps: none>
MIGRATIONS: <the state file's MIGRATIONS line: what step 0 applied, the one that failed, the ones that break other branches, what was put back for a database newer than the branch, the app starts the run made; or none>
USER: <what the user said in this session that bears on this step, word for word, or none>
AGENTS FILE: <run folder>/agents/<prefix>-lead.md, with -r<j> on a re-dispatch
RESUME: none, or the earlier leads' agents files and why each stopped
```

The run folder: for step 1, HEAD at step 0; for step 2, HEAD when you
first send its lead (a new folder when commits landed after step 1);
steps 3 and 4 use step 2's; a re-dispatch keeps its step's folder. A run
never reuses a folder an earlier run made. When a step needs a new one,
make it once, before its dispatch, with
`sh "<skill dir>/scripts/new-folder.sh" "<ticket folder>/runs/run-<sha>" -`,
which prints the one it made, with its `agents/`: `run-<sha>`, or
`run-<sha>-2`, `-3` when that is taken. Record its own `tree-id.txt`
(step-0.md item 1), and write the path
to the state file (`state.sh <state file> field 'RUN FOLDER' <path>`).
The inputs: step 2 gets the digest; step 3 the digest and the verdict
list; step 4 the digest, the audited list, and the sheets, never the raw
verdict list. The media reader's notes files go to the step 1 lead's
`INPUTS` (written `<path> (read it when it exists)`) whenever step 0
asks about media, and to the step 2 lead's for each download asked for.
The prefix is `digest-`, `run-`, `audit-`, or `final-`.
