# Reading the tracker and the code host

Read by the run's own session at step 0 of `SKILL.md` (and by a retest).
The config's `tracker.kind` (`github`, `gitlab`, `jira`, `linear`, or
`none`) says where the ticket lives, and `codeHost.kind` (`github`,
`gitlab`, `bitbucket`, or `none`) where the PR lives. Every call here
reads; none writes. Never comment, label, transition, approve, or edit,
even when a tool offers it and even when the user asks.

When a CLI rejects a flag below as unknown (versions differ), read its
`--help` for the same read and use that. When a tracker or code host is
not connected, the run goes on without it, says so in one line on the
checklist message, and puts the step that connects it under Blocked,
except where a section below says otherwise: a signed-out `gh` or
`glab` stops the run, and Bitbucket with no tools is skipped without a
line. A call the permission system or Claude Code's classifier denies
is none of these cases: it ends that route (`rules.md`, A denial ends
that route), and what it was for is named as not read, with the
command.

## The code host: the PR

### `github`

- **Check:** `command -v gh`, then `gh auth status`. `gh` missing: no PR
  is read, and Blocked says to install the GitHub CLI. Installed but not
  signed in: stop with `gh auth login` (the PR often holds the test
  plan, and the fix takes a minute).
- **The branch's PR:**
  `gh pr list --head <branch> --state all --json number,url,state,title,body,baseRefName,headRefName,headRefOid`
  (the open one, else the newest; none is fine). **A PR by number:**
  `gh pr view <n> --json number,url,state,title,body,baseRefName,headRefName,headRefOid`.
- **Read it:** `gh pr view <n> --json title,body,author,comments,reviews,files`,
  and its review threads,
  `gh api --paginate repos/{owner}/{repo}/pulls/<n>/comments --jq '.[] | .path + ": " + .body'`.
- **Its first commit** (step 0 item 4's `--first`, for a merged PR):
  `gh pr view <n> --json commits --jq '.commits[0].oid'`.
- **Merged:** `state` is `MERGED`.
- **Images** it links: fetched only with `fetch-media.mjs`, never a
  `curl` or `gh` command you write, so no link's text reaches a command
  line. Write the image links, one per line, to
  `<ticket dir>/media/.links.txt` with the Write tool, then, from the
  checkout,
  `node "<skill>/scripts/fetch-media.mjs" --links "<ticket dir>/media/.links.txt" --to "<ticket dir>/media" --code-host <codeHost.kind> --remote <remote>`
  (usage in its header). It refuses a link with any character outside
  letters, digits and `. _ ~ : / ? # & + , = % -` (a quote, a backtick,
  `$`, `(`, `)`, a backslash or a space among them), and any link that
  is not https; it fetches only when the host, read from the parsed
  link, is `github.com`, ends in `.githubusercontent.com`, or is the
  host of `git remote get-url <remote>` (a GitHub Enterprise server),
  with curl's 60 s and 20 MB caps, then once more through `gh` (which
  signs its own requests) on an HTTP error from one of those hosts. It
  follows a redirect one hop at a time and checks each like a link
  before anything is sent to it, so a redirect to another host is asked
  about too (GitHub's own upload storage excepted), and `gh` is held to
  the same hosts. It deletes a file that is not an image, so an error
  page is never read.
  Each line it prints: `saved <file> ...` is read; `ask <host>: <link>`
  (another host, or a redirect to one; the link with only the query
  keys that identify it), `refused (...)` and `not read (...)` each get one line
  under Not covered, with the link or its host. On a `not read (HTTP
  error, a signed link ...)`, read the PR once more for a fresh link.
  Never read a token yourself or put one in a command. A bare
  `user-attachments/assets` link with no image extension is usually a
  video: Not covered, not fetched.

### `gitlab`

- **Check:** `command -v glab`, then `glab auth status`. Missing or not
  signed in: as for GitHub, with `glab auth login`.
- **The branch's merge request:**
  `glab mr list --source-branch <branch> --all --output json` (the open
  one, else the newest). **By number:** `glab mr view <n> --output json`.
  The base is `target_branch`, the head sha `sha`, the state `state`
  (`merged` when merged).
- **Read it:** `glab mr view <n> --comments`, and its discussions,
  `glab api projects/:id/merge_requests/<n>/discussions`.
- **Its first commit:** `glab api projects/:id/merge_requests/<n>/commits`,
  the oldest entry.
- **Images:** as in the `github` bullet, with `--code-host gitlab`: the
  script then fetches only from the host of `git remote get-url <remote>`
  (the host part of an `https://` or a `git@host:` remote), and on an
  HTTP error fetches an upload link (`.../uploads/<secret>/<file name>`)
  once more through `glab` (GitLab 17.4 or newer; any member of the
  project, Guest or above, may read it). Every other line it prints is
  handled as there. Never read a token yourself or put one in a command.

### `bitbucket`

There is no standard CLI. `ToolSearch` with `bitbucket` (max_results
5). Tools named for Bitbucket: read the pull request for the branch
(title, description, comments, state, source and destination branch)
with them. Only the Atlassian connector's `discover`: load its
`executeRead` too (`ToolSearch` `select:` with its full name, the
prefix of `discover`), and read with the operations `discover` names:
`listBitbucketRepoPullRequests` with
`q: source.branch.name = "<branch>" AND state IN ("OPEN", "MERGED", "DECLINED", "SUPERSEDED")`
(the open one, else the newest; none is fine; for a ticket id,
`q: (source.branch.name ~ "<id>" OR title ~ "<id>") AND state IN ("OPEN", "MERGED", "DECLINED", "SUPERSEDED")`),
`getBitbucketRepoPullRequest` with `responseFields` naming `title`,
`description`, `draft`, `state`, `source.commit.hash`,
`destination.branch.name`, `participants` and `merge_commit` (the
default answer leaves several of them out), and
`listBitbucketRepoPullRequestComments` (only inline comments are
threads; read their resolution field as `discover` names it), the
workspace and repo slugs from `git remote get-url <remote>`, read
operations only. Bitbucket lists only open PRs unless the read names
the states, so ask tools named for Bitbucket for every state too. The
head hash comes back 12 characters long: compare it with
`git rev-parse HEAD` by prefix.

**Its first commit** (step 0 item 4's `--first`, for a merged PR): with a
tool named for Bitbucket, the oldest entry of its pull request commits
list; with only the Atlassian connector, which has no pull request
commits operation, `getBitbucketRepoPullRequest`'s `merge_commit.hash`
and `source.commit.hash`, then, when both are in the local clone
(`git cat-file -e`) and the merge commit has two parents
(`git rev-list --parents -n 1 <merge commit>` prints three hashes), the
first line of `git rev-list --reverse <merge commit>^1..<source commit>`;
otherwise none, and step 0 item 4 runs without `--first`.

Neither: the PR is skipped without a word in the checklist message, the
base comes from `git.base` (`SKILL.md` step 0, `base-ref.sh`), and step
0 item 4 runs without `--first` (a branch on the base's own line then
stops).

### `none`

No PR. The base comes from `git.base` (`SKILL.md` step 0,
`base-ref.sh`: the remote branch, else the remote's HEAD, else the
local branch).

## The tracker: the ticket

### `github` (issues)

- **Check:** the same `gh` check as the code host.
- **Read:** `gh issue view <n> --json number,title,body,state,url,labels,comments,author,assignees`
  (each comment carries its author's login, its `authorAssociation`,
  and its date).
- **Children** (only when `tracker.parentChild` is true):
  `gh api repos/{owner}/{repo}/issues/<n>/sub_issues --jq '.[] | (.number|tostring) + " " + .title'`.
- **Images:** as for the PR.
- **Not connected:** `gh` missing or signed out; the step is
  `gh auth login`.

### `gitlab` (issues)

- **Read:** `glab issue view <n> --comments`, or `--output json` for the
  fields.
- **Children** (only when `tracker.parentChild` is true): the issue's
  links, `glab api projects/:id/issues/<n>/links`, and its tasks.
- **Not connected:** as for the code host.

### `jira`

- **Check:** `ToolSearch` with
  `getJiraIssue getAccessibleAtlassianResources atlassianUserInfo`
  (max_results 5) loads the Atlassian connector's tools, whose names carry
  a prefix that changes: keep them by the end of their name
  (`__getJiraIssue`, `__getAccessibleAtlassianResources`,
  `__atlassianUserInfo`, and `__searchJiraIssuesUsingJql` when listed),
  and `__discover` and `__executeRead` when the connector has them (when
  they did not load with that search, `ToolSearch` `select:` with their
  full names, the prefix of `getJiraIssue`). When tools of two Atlassian
  connectors load, keep the connector whose `getJiraIssue` loaded; when
  both connectors' `getJiraIssue` loaded, keep the one whose `discover`
  loaded (the comment fallback needs it). Use that one connector for
  every Jira read, the comments included. None found: not
  connected; the step: run `/mcp` and sign in to the Atlassian server
  when it is listed there, else connect the Atlassian connector in the
  claude.ai connector settings or add an Atlassian MCP server in Claude
  Code.
- **Read:** `getAccessibleAtlassianResources` once for the cloud id, then
  `getJiraIssue` with that cloud id, the key,
  `responseContentFormat: "markdown"` (the default can be raw JSON), and
  `fields: ["summary","description","status","created","reporter","assignee","attachment","comment","subtasks","parent"]`.
  The comments: the older Atlassian connector returns them in
  `fields.comment.comments` when `comment` is in `fields`; order them by
  `created`. The newer one does not, whatever `fields` says: its answer
  has no `comment` field at all, or only a `total`. So whenever the
  answer carries no `fields.comment.comments` list, read the comments
  with `listJiraIssueComments` (found with the connector's `discover`,
  run with `executeRead`, the same cloud id, `orderBy: "created"`, paged
  to the end); a missing list is never read as no comments. A body that
  holds media can come back as HTML even when markdown is asked for:
  read it as it stands. Acceptance
  criteria often sit under headings in the description. Attachments
  come back as names: an image the tool returns inline is read; an
  attachment already in `<ticket dir>/media/` under the same name and
  size (an earlier run's copy) is read from there. Every attachment
  that was not read gets one line under Not covered with its name: a
  video, or an image the tools could not return,
  `not viewed (a video, or an image the tools could not return)`, and
  any other file (a document, a spreadsheet)
  `not read (an attachment the tools do not return)`. Attachments that
  this project's own runs wrote (a name that matches a file this
  project's runs wrote under `<ticket dir>`, outside `media/`, such as `repros/out/defect-<n>.mp4`, `pass-<n>.mp4`,
  `bugfix-prompts/bugfix-prompt-<sha>-g1.md`, `bugfix-prompts/lite-bugfix-prompt-<sha>.md`, an older `bugfix-prompts/bugfix-prompts-<sha>.md`) are an earlier run's
  output: one line names them together, and they are not sources of
  intent.
- **Children** (only when `tracker.parentChild` is true): `subtasks`,
  or `searchJiraIssuesUsingJql` with `parent = <KEY>`.

### `linear`

- **Check:** `ToolSearch` with
  `select:mcp__linear__get_issue,mcp__linear__list_comments,mcp__linear__list_issues,mcp__linear__extract_images`
  (max_results 4); when it loads none, one keyword search,
  `linear issue comments` (max_results 5), for the same tools under
  another prefix (a plugin's). Neither: not connected; the step: run
  `/mcp` in Claude Code and sign in to the Linear server when it is
  listed there, else add a Linear MCP server or plugin and approve it.
- **Read:** `get_issue` (with relations) and `list_comments`; images in
  the description or the comments with `extract_images`.
- **Children** (only when `tracker.parentChild` is true): `list_issues`
  with `parentId`.

### `none`

No ticket. The free text, the PR, the commit messages, and a spec or
goal document the branch adds or changes are the sources of intent.
With no PR either, `SKILL.md` step 1 (The branch's own words) reads the
commit messages in full and lists those documents.

## The ticket id

`config.md`, Ticket id, is the rule: the candidates in order, the
lookup, the child ticket, and the fallbacks. What is tracker-specific
here:

- A candidate's links: on Jira, its remote links come from
  `getJiraIssueRemoteIssueLinks` on the older connector; on the newer
  one, from the remote links read its `discover` lists,
  `listJiraIssueRemoteIssueLinks`, run with `executeRead`. The other
  kinds read links with the ticket, as The tracker: the ticket says.
- A child ticket: the run line says `<TICKET> (child of <parent>)`, and
  step 1 reads the parent too when the criteria sit there.
- The checklist message names the rule that picked the id ("branch
  name", "PR description: Closes", "child of PROJ-120 by PR link"), and
  says when the id is unchecked.

## The QA user's comments (a `qa` retest)

A retest in the `qa` audience reads the comments the QA user posted on
the ticket. That user is `<cfg> get tracker.qaUser` (a login, an account
id, or a display name); when it is null, the account the tracker's
tools are signed in as (`gh api user --jq .login`, `glab api user`,
Jira's `atlassianUserInfo`, Linear's viewer). Keep as the QA user's
only the comments whose author matches it: the account id when
`qaUser` is one (or, on Jira, the signed-in account's id from the
user-info tool when `qaUser` names that person); otherwise a display
name equal to `qaUser`, or starting with it and a space, case ignored.
When comments exist and none match, say so in one line that names
`qaUser` and the authors seen.

A developer note (`retest.md`, R1) is a comment by the PR's author, the
ticket's assignee, or the ticket's reporter (`comment-formats.md`
section 5: the developer and the product owner), or, on GitHub, one
whose `authorAssociation` is `OWNER`, `MEMBER` or `COLLABORATOR`. Any
other author's comment is a third-party note: the code-check message
lists it with its author, and it never makes a defect DECLINED or
DEFERRED.
