# Reading the code host and the tracker

The config's `codeHost.kind` and `tracker.kind` pick the section (with no config: the code host guessed from the remote URL, and no tracker). Read only: never run a command or call a tool that comments, labels, approves, edits, transitions, links, or closes anything, even when a tool offers it. When a CLI rejects a flag below as unknown (versions differ), read its `--help` for the same read and use that. A command or tool call that the permission system or Claude Code's classifier denies is neither case: never try it again in other words or through another tool; name what could not be read and the denied command, and go on as for a reader that could not be read (step 2 item 6 and step 5 of `SKILL.md` decide whether that is a warning or a Not yet). When a reader is missing or not signed in, say what could not be read and go on with what git alone shows.

## Code host

What the judge needs from a PR: its state (open, closed, merged), whether it is a draft, its head branch and head sha, its base branch, the review decision, CI, the title and body, its author, its comments and reviews, and the unresolved review threads.

### `github` (the `gh` CLI)

- **Check:** `command -v gh`, then `gh auth status`. Missing or signed out: the code host is not read.
- **The branch's PR:** `gh pr list --head <branch> --state all --json number,state,isDraft,headRefOid,updatedAt` (the open one, else the newest; none is allowed).
- **One PR:** `gh pr view <n> --json number,url,state,isDraft,author,headRefName,headRefOid,baseRefName,reviewDecision,mergeStateStatus,statusCheckRollup,title,body,comments,reviews,mergeCommit` (each comment and review with its author, `authorAssociation`, and date), and its line comments, `gh api --paginate repos/{owner}/{repo}/pulls/<n>/comments` (each with `user.login`, `author_association`, and `created_at`). For a merged PR, `mergeCommit.oid` is its merge or squash commit, and its first commit is `gh pr view <n> --json commits --jq '.commits[0].oid'`.
- **PRs that name a ticket:** `gh pr list --state all --search "<id>" --json number,headRefName,title,body,state,url --limit 10`.
- **CI** from `statusCheckRollup`: failing when a check run's conclusion is `FAILURE`, `TIMED_OUT`, `CANCELLED`, `STARTUP_FAILURE`, or `ACTION_REQUIRED`, or a status context's state is `FAILURE` or `ERROR` (name each failing check); running when any is still pending, in progress, or a status context's state is `EXPECTED`; passing when there are checks and none of the above; none when the list is empty.
- **Unresolved review threads:**
  `gh api graphql -F o='{owner}' -F r='{repo}' -F n=<n> -f query='query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){reviewThreads(first:100){nodes{isResolved comments(first:1){nodes{author{login} body path}}}}}}}'`.
  Keep the nodes with `isResolved` false.
- **A fork's head** not in the clone: `SKILL.md` step 1's `--fetch <remote>`, with `pull/<n>/head` after it.

### `gitlab` (the `glab` CLI)

- **Check:** `command -v glab`, then `glab auth status`. Missing or signed out: the code host is not read.
- **The branch's MR:** `glab mr list --source-branch <branch> --all --output json` (the open one, else the newest; none is allowed).
- **One MR:** `glab mr view <n> --output json`. Read `state` (`opened`, `closed`, `locked`, `merged`), `draft`, `author.username`, `source_branch`, `sha` (the head sha), `target_branch`, `title`, `description`, `web_url`, and `head_pipeline.status`; for a merged MR also `merge_commit_sha` (or `squash_commit_sha` when it was squashed), and its first commit is the oldest entry's `id` of `glab api --paginate "projects/:id/merge_requests/<n>/commits"`.
- **MRs that name a ticket:** `glab mr list --all --search "<id>" --output json`.
- **CI** from `head_pipeline.status`: failing for `failed`, `canceling`, or `canceled` (name the pipeline); running for `created`, `waiting_for_resource`, `waiting_for_callback`, `preparing`, `pending`, `running`, or `scheduled`; passing for `success`; none when there is no pipeline or it is `skipped` or `manual`.
- **Review decision:** `glab api projects/:id/merge_requests/<n>/approvals`; `approved` true is approved, else no approval yet.
- **Unresolved review threads:** `glab api --paginate "projects/:id/merge_requests/<n>/discussions?per_page=100"`; keep the discussions with a note that has `resolvable` true and `resolved` false, and read the first note's `author.username`, `position.new_path`, and `body`. The same answer holds the MR's comments: every note with `system` false.
- **A fork's head** not in the clone: `SKILL.md` step 1's `--fetch <remote>`, with `merge-requests/<n>/head` after it.

### `bitbucket`

There is no standard CLI. Run `ToolSearch` with `bitbucket` (max_results 5). Tools named for Bitbucket: read the pull request for the branch with them (title, description, draft, state, author, source and destination branch, head commit, comments). Only the Atlassian connector's `discover`: load its `executeRead` too (`ToolSearch` `select:` with its full name, the prefix of `discover`), and read with the operations `discover` names: `listBitbucketRepoPullRequests` with `q: source.branch.name = "<branch>" AND state IN ("OPEN", "MERGED", "DECLINED", "SUPERSEDED")` (the open one, else the newest; none is allowed; for a ticket id, the PRs that name it: `q: (source.branch.name ~ "<id>" OR title ~ "<id>") AND state IN ("OPEN", "MERGED", "DECLINED", "SUPERSEDED")`), `getBitbucketRepoPullRequest` with `responseFields` naming `title`, `description`, `draft`, `state`, `author`, `source.commit.hash`, `destination.branch.name`, `participants` and `merge_commit` (the default answer leaves several of them out), and `listBitbucketRepoPullRequestComments` (the PR's comments; only inline ones are threads; read their resolution field as `discover` names it), the workspace and repo slugs from `git remote get-url <remote>`, read operations only. Bitbucket lists only open PRs unless the read names the states, so ask tools named for Bitbucket for every state too. Bitbucket's `DECLINED` and `SUPERSEDED` are `closed`. Draft from `draft`; review approved when a participant has `approved: true`; CI from `getBitbucketRepoPullRequestMergeability` checks, none when it has no build check; unresolved threads from the inline comments; the head hash comes back short (12 characters), so compare it with `git rev-parse HEAD` by prefix. Neither: the judge works from git alone, as for `none`. For a merged PR: its merge commit is the pull request's `merge_commit.hash`, and its first commit is the oldest entry of the pull request commits tool when a tool named for Bitbucket has one. The Atlassian connector has no operation that lists a pull request's commits: take the PR's `merge_commit.hash` and `source.commit.hash` (`getBitbucketRepoPullRequest`), and when both are in the local clone (`git cat-file -e`) and the merge commit has two parents (`git rev-list --parents -n 1 <merge commit>` prints three hashes), the first commit is the first line of `git rev-list --reverse <merge commit>^1..<source commit>`; otherwise the first commit cannot be read.

### `none`, or no reader

The judge works from git alone and says what it could not read: the PR's state, draft, CI, review, threads, comments, and body (so no test plan from the PR). The base is the config's `git.base`. A ticket argument finds its branch among the remote branches only. The PR checks of `SKILL.md` step 5 cannot run; that is a warning, not a Not yet. If the user pastes the PR description into the chat, read its test plan from that.

## Tracker

The **QA user**, whose comments are QA records with `retestRecord` `tracker-thread`: the config's `tracker.qaUser` (a login, an account id, or a display name), else the account the tracker's reader is signed in as. Keep only the comments whose author matches it: the account id when `qaUser` is one (or, on Jira, the signed-in account's id from the user-info tool when `qaUser` names that person); otherwise a display name equal to `qaUser`, or starting with it and a space, case ignored. When comments exist and none match, say so in one line that names `qaUser` and the authors seen, and go on as the re-test does: no QA comment, so a local record stands in (`SKILL.md` step 3), never a Not yet.

### `github` (issues, the `gh` CLI)

- **Check:** the same as the code host.
- **The issue and its comments:** `gh issue view <n> --json number,title,body,url,state,comments` (each comment has its author's login, its body, and its date).
- **The signed-in user:** `gh api user --jq .login`.
- **Links this PR:** the PR's title or body names the issue (`#<n>`, `Closes #<n>`).
- **A bare number** is a PR when `gh pr view <n>` finds one, else an issue.
- **Children** (only when `tracker.parentChild` is true): `gh api repos/{owner}/{repo}/issues/<n>/sub_issues --jq '.[] | (.number|tostring) + " " + .title'`.

### `gitlab` (issues, the `glab` CLI)

- **Check:** the same as the code host.
- **The issue:** `glab issue view <n> --output json`; its comments: `glab api "projects/:id/issues/<n>/notes?sort=asc&per_page=100"`, leaving out notes with `system` true.
- **The signed-in user:** `glab api user` (its `username`).
- **Links this MR:** the MR's title or description names the issue (`#<n>`, `Closes #<n>`).
- **A bare number** is an MR when `glab mr view <n>` finds one, else an issue.
- **Children** (only when `tracker.parentChild` is true): the issue's links, `glab api projects/:id/issues/<n>/links`.

### `jira` (the Atlassian connector)

- **Check:** `ToolSearch` with `getJiraIssue getAccessibleAtlassianResources atlassianUserInfo` (max_results 5). The tools' names carry a prefix that changes: keep them by the end of their name, and `__discover` and `__executeRead` when the connector has them (when they did not load with that search, `ToolSearch` `select:` with their full names, the prefix of `getJiraIssue`). When tools of two Atlassian connectors load, keep the connector whose `getJiraIssue` loaded; when both connectors' `getJiraIssue` loaded, keep the one whose `discover` loaded (the comment fallback needs it). Use that one connector for every Jira read, the comments included. None found: not connected; the fix: run `/mcp` and sign in to the Atlassian server when it is listed there, else connect the Atlassian connector in the claude.ai connector settings or add an Atlassian MCP server in Claude Code.
- **Read:** `getAccessibleAtlassianResources` once for the cloud id, then `getJiraIssue` with that cloud id, the key, `responseContentFormat: "markdown"`, and `fields: ["summary","description","status","created","attachment","comment","subtasks","parent","issuelinks"]`. The comments: the older Atlassian connector returns them in `fields.comment.comments` when `comment` is in `fields`; order them by `created`. The newer one does not, whatever `fields` says: its answer has no `comment` field at all, or only a `total`. So whenever the answer carries no `fields.comment.comments` list, read the comments with `listJiraIssueComments` (found with the connector's `discover`, run with `executeRead`, the same cloud id, `orderBy: "created"`, paged to the end); a missing list is never read as no comments. A body that holds media can come back as HTML even when markdown is asked for: read it as it stands.
- **The signed-in user:** `atlassianUserInfo`.
- **Links this PR:** an attachment, a remote link (`getJiraIssueRemoteIssueLinks` on the older connector; on the newer one, the remote links read its `discover` lists, `listJiraIssueRemoteIssueLinks`, run with `executeRead`), or the description carries the PR's URL.
- **Children** (only when `tracker.parentChild` is true): `subtasks`, or `searchJiraIssuesUsingJql` with `parent = <KEY>` when it is listed.

### `linear` (a Linear MCP server)

- **Check:** `ToolSearch` with `select:mcp__linear__get_issue,mcp__linear__list_comments,mcp__linear__list_issues` (max_results 3); when it loads none, one keyword search, `linear issue comments` (max_results 5), for the same tools under another prefix. Neither: not connected; the fix: run `/mcp` in Claude Code and sign in to the Linear server when it is listed there, else add a Linear MCP server or plugin and approve it.
- **Read:** `get_issue` (with relations and attachments) and `list_comments`.
- **The signed-in user:** the server's viewer or `me` lookup.
- **Links this PR:** an attachment carries the PR's URL.
- **Children** (only when `tracker.parentChild` is true): `list_issues` with `parentId`.

### `none`

No ticket is read. The test plan can come only from the PR body, and the QA record only from the local ticket folder, whatever the audience.
