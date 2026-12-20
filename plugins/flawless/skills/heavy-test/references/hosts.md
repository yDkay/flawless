<!-- Generated from shared/references/hosts.md by tools/sync.mjs. Edit the source, not this copy. -->
# Tracker and code host: how to read them, by kind

Read by whoever this skill tells to find a PR, a base branch, a ticket,
its comments, or its media. The config names the kinds
(`tracker.kind`, `codeHost.kind`; `node "<skill dir>/scripts/qa-config.mjs" get tracker`
and `get codeHost`). Every operation here is a read; a write tool a
server offers is never called (`references/rules.md`).

`<remote>` is the config's `git.remote` (default `origin`).
`<remote>/<base>` in a command means the base ref (The base branch,
below): the local `<base>` when the repo has no such remote ref.

## Is it connected?

Checked once, at step 0, and carried in every lead's dispatch as
`TRACKER: <kind>, connected or not connected, or none` and
`CODE HOST: <kind>, connected or not connected, or none`.

| Kind | Connected when |
|---|---|
| `github` | `gh auth status` exits 0 |
| `gitlab` | `glab auth status` exits 0 |
| `bitbucket` | `ToolSearch` with the query `bitbucket` finds read tools for pull requests, or finds the Atlassian connector's `discover` tool and one `discover` call lists Bitbucket pull request reads under `executeRead` (no CLI is assumed) |
| `jira` | `ToolSearch` with `getJiraIssue getAccessibleAtlassianResources atlassianUserInfo` (max_results 5) loads the Atlassian connector's tools (Jira, the Atlassian connector, below) |
| `linear` | `ToolSearch` with the query `linear` finds a tool that reads an issue |
| `none` | not used: the dispatch reads `TRACKER: none` or `CODE HOST: none`, and nothing is reported as not read |

A tracker of kind `github` or `gitlab` is read with the same CLI as the
code host of that kind. A kind other than `none` that is not connected
is never a stop: the run goes on from what it can read, and the final message says what was not read and
the step that connects it (sign the CLI in, or connect the server).

## The code host

### The PR for this branch

| Kind | Command |
|---|---|
| `github` | by number: `gh pr view <n> --json number,url,state,author,baseRefName,headRefName,headRefOid,title,body`; by branch: `gh pr list --head <branch> --state all --json number,url,state,author,baseRefName,headRefName,headRefOid,title,body` |
| `gitlab` | by number: `glab mr view <n> -F json`; by branch: `glab mr list --source-branch=<branch> --all -F json` |
| `bitbucket` | the pull request read tools `ToolSearch` found, or those `executeRead` operations (`listBitbucketRepoPullRequests` with `q: source.branch.name = "<branch>" AND state IN ("OPEN", "MERGED", "DECLINED", "SUPERSEDED")`, `getBitbucketRepoPullRequest`, `listBitbucketRepoPullRequestComments`), with the workspace and repo slugs from `git remote get-url <remote>`; by id or by source branch. Bitbucket lists only open PRs unless the read names the states, so ask tools named for Bitbucket for every state too |
| `none` | no PR |

By branch, take the open one, else the newest; none listed means no PR.
Normalize what you read to: number, url, state (`open`,
`merged`, or `closed`), author, base branch, head branch, head sha,
title, body.
GitHub's and Bitbucket's `MERGED` and GitLab's `merged` are `merged`;
Bitbucket's `DECLINED` and `SUPERSEDED` are `closed`.

### The base branch

The one the user's message names (`base <x>`, as in `base release/2.4`),
else the PR's base branch, else the config's `git.base` (the loader
fills it, `main` when the config names none). Then one rule, the one
`/flawless:lite-test` uses too, with `--named` before `<remote>` for a
base the user named (on its exit 2, `<x>` is no branch: stop with its
line when the user meant one, and go on without it when "base" was a word
of a sentence):

```bash
sh "<skill dir>/scripts/base-ref.sh" <remote> <base>
```

It fetches the base once and prints the base ref: `<remote>/<base>`;
else the remote's default branch; else the local `<base>` when the repo
has no remote or the remote has neither. From here on `<base>` is that
ref without its `<remote>/` (and without the `remotes/` or `heads/` in
front, which it prints when a tag or a branch here has the same short
name). A fetch that fails, the remote's default
standing in for a base the remote lacks, or a local base prints one
line on stderr, and the ref stands. Two exits are no stop, and only
change how `base-sha.mjs` below is called: 3, the ref is not confirmed
(the fetch failed, or a local base stands in for a remote one), so it
may be stale: `--stale`; 4, the fetch failed and the remote's default
stands in for a base not here: `--guess`. Exit 2 means
nothing resolves: say so in one line and stop the run before the state
file, since there is nothing to compare against. When the code host is
not connected and the config's base is used, step 0 says so in one line
(a re-test in its step-0 message), since a PR into another branch then
reads a wrong diff. With `codeHost.kind` `none`, that line reads `the
config names no code host, so the config's base is used`.

In a full run with no PR read and no base named by the user, once the
base sha (below) is known,
`node "<skill dir>/scripts/nearer-base.mjs" <remote> <base ref> <base sha>`
prints nothing, or one line that names the nearer branches merged into
this one (exit 2: go on without it). Step 0 says it as it reads, and
appends it to `blocked.md` once step 1's run folder is made, so step 4
puts it in the report's Blocked and the message's To do. The base never
moves for it.

### The base sha: attribution always reads the merge base

With the base ref `base-ref.sh` printed (when it exited 3 or 4, or
noted a local base, carry the header line `Base may be stale` into the
digest), the base sha is what

```bash
node "<skill dir>/scripts/base-sha.mjs" <base ref> [--first <the PR's first commit>] [--stale | --guess]
```

with `--stale` or `--guess` as `base-ref.sh`'s exit says (and `--first`
then for an open PR too, when the code host can be read: it can settle
the base), prints (`--head <sha>` in place of `HEAD` where a step names another
head): the merge base of `<base ref>` and `HEAD` while the branch is not
merged (read with `--all`: a criss-cross as exit 0 and 3 say below).
It is the commit the diff is measured from and the base code every
attribution reads (`git show <base sha>:<file>`). Never the tip of
`<remote>/<base>`: once a PR is merged, the tip already holds the
branch's own code, and a defect the branch introduced would read as
already on the base. Every diff of the branch is
`git diff <base sha>...HEAD` (or `<base sha>..HEAD`, which is the same
range from a merge base).

Once the branch is already inside the base, the merge base is `HEAD`
itself, and the script finds the base from git alone. It follows the
merge on the base's own line that brought `HEAD` in, then the parent it
came through, and so on down. With one merge where `HEAD` came in
through a second parent, the PR's merge commit, the base is the merge
base of that commit's first parent and `HEAD`: the base the PR had when
it merged, so work the branch merged in from the base before it landed
stays on the base side. With two or more (a pushed `git pull` of a local
base branch after the PR merged, a stacked branch, or a `git pull` on
the branch after the tested head), it cannot tell which one is the PR's
and exits 3 (below), with the outermost one's base. Only
when `HEAD` is on the base's own line (a fast-forward, or the merge
commit itself checked out), or with `--stale` or `--guess`, does it need
`--first`, the PR's first commit:

| Kind | First commit of the PR |
|---|---|
| `github` | `gh pr view <n> --json commits --jq '.commits[0].oid'` |
| `gitlab` | `glab api --paginate "projects/:id/merge_requests/<n>/commits"`, the oldest entry's `id` |
| `bitbucket` | the pull request commits tool `ToolSearch` found, the oldest commit. The Atlassian connector has no pull request commits operation: read the PR with `getBitbucketRepoPullRequest` through `executeRead`, take its `merge_commit.hash` and `source.commit.hash`, and when the merge commit has two parents (`git rev-list --parents -n 1 <merge commit>` prints three hashes), the first commit is the first line of `git rev-list --reverse <merge commit>^1..<source commit>`; a merge commit with one parent (a fast-forward merge) or none on the PR leaves no first commit |

Its exit code decides:

- **0**: the base sha. When the branch is already merged, or the base
  and the branch have two equally good merge bases that both sides joined
  with the same merge (a criss-cross: the base is then the branch's merge
  of them), its one line on stderr says how it found the base: it goes on
  the step-0 message.
- **3, base uncertain**: the branch merged its base in, then landed by a
  fast-forward, or came in through two merges or more, or the base and
  the branch have two or more equally good merge bases that were not
  joined the same way on both sides (a criss-cross, where each side
  merged the other's earlier work: `git merge-base --all` lists them, and
  the line names them), so no rule tells its own commits from the base's;
  or the base could not be fetched and `HEAD` holds all of it as it
  stands here, so `HEAD` may hold newer base work too (the line then
  gives the user's way out, a fetch in their own terminal).
  The sha it prints is a guess: one that may be older than the true base,
  never inside the branch, or with a criss-cross git's own pick of the
  merge bases, where work of either side may read as the other's. Carry
  on with it, its line on the step-0 message, under two rules for the
  whole run. No migration is applied on its own: `<loader> migrate`
  does not run, and the items that need a migration the branch adds are
  ⬜ with `migration <name> not applied: base uncertain`. Every call of
  the attribution helper adds `--base-uncertain`, so its `RESULT:` is
  `needs judgment (base uncertain)`, never a definite `introduced` or
  `unchanged since base`: a hunk may be base work the branch merged in,
  so the attribution reads where it came from before it blames the
  branch. `git blame -L <line>,<line> <base sha>..HEAD -- <file>` names
  the commit that wrote the line; it is base work when a merge of the
  base brought it in (`git log --merges --format='%h %s' <base sha>..HEAD`
  lists the merges, and `git log --oneline <merge>^1..<merge>^2` what
  each one brought in).
- **4**: nothing on this checkout can be compared (the branch is on the
  base's own line and there is no PR's first commit): say so in one
  line, with its line, and stop the run before the state file.
- **2**: its line; stop the same way.

### Comments, reviews, and the PR's media

| Kind | Read |
|---|---|
| `github` | `gh pr view <n> --json body,comments,reviews`; line comments: `gh api --paginate repos/{owner}/{repo}/pulls/<n>/comments` |
| `gitlab` | `glab mr view <n> --comments`; line comments: `glab api --paginate "projects/:id/merge_requests/<n>/discussions"` |
| `bitbucket` | the pull request comments tool, or `listBitbucketRepoPullRequestComments` through `executeRead` (The PR for this branch) |

Images and videos in a PR body or comment are links. A video on GitHub
is often a `user-attachments/assets` URL alone on its line (an image sits
inside `![]()` or an `<img>` tag). Every link is fetched by
`scripts/fetch-media.mjs` (usage in its header), never by a `curl` or a
CLI command you write yourself: a link's text never goes into a command
line, since whoever can comment on the PR or the ticket picks it. Write
the links, one per line, to a file with the Write tool
(`<ticket folder>/media/.links.txt`), then:

`node "<skill dir>/scripts/fetch-media.mjs" --links "<ticket folder>/media/.links.txt" --to "<ticket folder>/media" --code-host <codeHost.kind> --remote <remote> --tracker <tracker.kind>`

run from the checkout (the remote's host and the CLI retry are read
there), with `--video` added for videos and recordings. It checks each link
before anything runs: only letters, digits and `. _ ~ : / ? # & + , = % -`
(a link with a quote, a backtick, `$`, `(`, `)`, a backslash, a space,
`@` or a bracket is refused and named as not read, with the link as
JSON), https only, no user name or port, and a host read from the
parsed link: `github.com` and `*.githubusercontent.com` for a `github`
code host, the host of `git remote get-url <remote>` for any kind, and
the Linear upload host when the tracker is `linear`, and the subdomains
of the remote's host (a GitHub Enterprise server's `media.<host>`). These are the hosts
fetched without the user's OK (an image, by the step 1 lead); a link on
any other host comes back as `ask <host>: <link>`, is not fetched, and
goes under `NOTES` as media for the orchestrator to ask about
(`references/step-0.md`, Media), as a video does. Any other host on
this machine or a private network (an IP address, a single-label name
such as `localhost`, a `.local`, `.internal`, `.lan` or `.home.arpa`
name) is refused, and a yes cannot fetch it, so never ask the user
about one. The exception is a neighbour of the remote's host under its
parent domain (an instance's object storage beside it): it is asked
about like any other host, and a yes fetches it. Only after the user says yes to
that link by name in chat is it fetched with `--approved`, in a call of
its own whose links file holds that link alone (the script refuses
`--approved` for a file of more than one link). `--approved` skips the
host check for that link and every redirect it makes, and no other
check. An `ask` or `not read` line names the link without its fragment
and with only the query keys that identify it (`v`, `t`, `id`, `list`,
`index`, `dl`, `page`), with a short hash in brackets after it when two
links would print alike; the lines come in the order of the links file,
so the Nth line is the Nth link, and a fetch after a yes passes the
link as the file holds it.

The script fetches with `curl -q -fs --proto =https`, one request at a
time and never with `-L`, an image with the 60 s and 20 MB caps for the
whole chain, the link passed as an argument and never through a shell.
It follows a redirect itself, at most 5, and checks the URL each one
names the way it checks a link before anything is sent to it: one to
another host comes back as `ask <that host>: <link>`, asked about like
any other host's link (a yes and `--approved` then cover its
redirects), and one to plain http, a port, a user name, a host on this
machine or a private network, or a loop, is not read, approved or not.
A host the user said yes to, beyond the code host's own and its
neighbours, is looked up first: every address it has must be public,
and curl is pinned to those addresses. Behind the user's proxy the pin
cannot apply, since the proxy resolves the name: a name that does not
resolve here is then fetched through the proxy, and one that resolves
inside is still refused. With `-q` first, curl reads no `~/.curlrc`:
a proxy must come from `HTTPS_PROXY` and `NO_PROXY`, and a CA bundle
from `CURL_CA_BUNDLE`. Only the code host's own storage is
followed without asking: a redirect from `github.com` to
`github-production-user-asset-6210df.s3.amazonaws.com` (GitHub's), and
one from `bitbucket.org` to `bbuseruploads.s3.amazonaws.com` (Bitbucket
Cloud's). A GitLab instance keeps uploads where its admin chose, so a
GitLab upload that redirects to object storage is asked about. When the
fetch fails with an HTTP error and the host is the code host's own, it
fetches once more through the code host's CLI, which signs its own
requests (`gh api` for a `github.com` link, the contents
API for a `raw.githubusercontent.com` link, `gh api --hostname` for a
GitHub Enterprise remote, `glab api "projects/:id/uploads/..."` for a
GitLab upload link, GitLab 17.4 or newer). The CLI runs through a
filter in the script that lets it reach only the code host's own hosts,
its API and its storage (any host with `--approved`, held to the same
private-network and address checks), through the user's own http or
https proxy when `HTTPS_PROXY` names one (a socks proxy is not
supported, and the line says so); a redirect it follows elsewhere is
not read, with the host and the reason named. One gap: gh and glab
never send `localhost`, `127.0.0.0/8` or `::1` through a proxy, so a
redirect the code host made to one of those would bypass the filter
(it would also need a certificate this machine trusts). Other `.githubusercontent.com`
links are signed and expire: on `not read (HTTP error, a signed link ...)`,
read the PR once more for a fresh link and fetch that. It deletes a
file that is not `image/*` (an image), an HTML or text page (a video),
a CLI file over 20 MB, an empty file, a PNG, JPEG, WebP or MP4-family
file that ends before its own format says it does, and any failed fetch
or success status but 200 and 203 (206 is a part of a file), so neither
an error page nor half a file of those formats is read as media. A download goes to a temp file beside its file and
replaces it only once it has passed every check, so a fetch that stops
(an `ask`, an error, a wrong type, Ctrl-C, which ends it at once)
leaves an earlier copy as it was. A file is named after the link's last path part (a leading `.`
becomes `-`); `media/.sources.json` records which link each name came
from, so a fetch of the same link (signed again or not) replaces its
file and another link of that name, in any letter case, gets `-2`,
`-3` ..., in a later call too, and in a call that runs at the same time (calls into one folder take
turns under `media/.fetch-media.lock`; one held for more than 45 s by a
run that is still alive leaves that link `not read (could not save it:
another run holds .fetch-media.lock ...)`, and a stale one is taken over;
`the lock <path> cannot be read (<why>)` is a file or folder in its
place to remove when no other fetch runs). Each line it prints is `saved <file> ...`,
`ask <host>: <link>`, `refused (<why>): <link>` or
`not read (<why>): <link>`: a refused or not-read link is named as not
read, with its link (a file the image check deleted goes under `NOTES`
as media to ask about). A fetch the permission system or the classifier
denies is not an HTTP error: it ends that route (`references/rules.md`,
A denial ends that route), and the files are named as not read.

Never read a token yourself or put one in a command, a file or a
message.

## The tracker

### The ticket id

`references/config.md`, Ticket id, is the rule: the candidates in
order, the lookup, the child ticket, and the fallbacks when the tracker
cannot be read or nothing matches. The closing-issues calls it names
are this file's code host CLIs; the lookup reads with Reading a ticket,
below. The id is settled once, at step 0.

### Settling on a child ticket

Only when `tracker.parentChild` is true, by config.md's Ticket id (the
child whose links carry the PR's URL, else the one whose title matches).
Listing the children:

| Kind | Children |
|---|---|
| `linear` | the issue list tool with the parent id |
| `jira` | the search tool with `parent = <KEY>` |
| `github` | `gh api --paginate repos/{owner}/{repo}/issues/<n>/sub_issues` |
| `gitlab` | none: treat as no children |

### Reading a ticket

| Kind | Read |
|---|---|
| `github` | `gh issue view <n> --json number,title,body,labels,comments,url` |
| `gitlab` | `glab issue view <n> --comments` |
| `jira` | `getJiraIssue`, then the comments as Jira, the Atlassian connector, below, says (summary, description, acceptance criteria fields, attachments, links) |
| `linear` | the issue tool (description, attachments, parent and children) and the comments tool |

Read the description, every comment in order, and the links to other
tickets the description names. A ticket that names another ticket as
the source of its criteria gets that one read too, and the digest says
so.

### Jira, the Atlassian connector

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
  connected; the step is to connect the Atlassian connector (in the
  claude.ai connector settings, or an Atlassian MCP server in Claude
  Code).
- **Read:** `getAccessibleAtlassianResources` once for the cloud id, then
  `getJiraIssue` with that cloud id, the key,
  `responseContentFormat: "markdown"` (the default can be raw JSON), and
  `fields: ["summary","description","status","created","reporter","assignee","attachment","comment","subtasks","parent","issuelinks"]`.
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
  attachment already in `<ticket folder>/media/` under the same name and
  size (an earlier run's copy) is read from there; every
  image or video attachment that was not viewed is named as not read,
  with its name (Media on the ticket, below).

### The QA user's own comments (re-test, `qa` audience)

`tracker.qaUser` names the account whose comments are this tester's QA
record. Keep only the comments whose author matches it: the account id
when `qaUser` is one (or, on Jira, the signed-in account's id from the
user-info tool when `qaUser` names that person); otherwise a display
name equal to `qaUser`, or starting with it and a space, case ignored.
When comments exist and none match, name their authors in the stop
line. Read the rest as the thread (the developer's notes among them).
With no `qaUser`, the account the tracker's tools are signed in as
(`gh api user --jq .login`, `glab api user`, Jira's
`atlassianUserInfo`, Linear's viewer); ask the user only when none can
be read.

### Media on the ticket

Images and screenshots are part of reading the ticket: read them with
the tracker tool's image reader when it has one, or fetch them like the
PR's. Videos and recordings need the user's OK before any download
(`references/step-0.md`, Media).

| Kind | How a file is fetched |
|---|---|
| `linear` | the issue and comment tools return upload URLs that expire within minutes: fetch them with `scripts/fetch-media.mjs` and `--tracker linear` as the PR's media above, right after reading them; a link on any other host is asked about, as there |
| `jira` | attachment content needs the tracker's sign-in: fetch only through the server's own attachment tool; without one, name the file as not read |
| `github`, `gitlab` | as the PR's media above |

A hosted recording (a video-sharing link) is no file the media reader
can fetch: name it as one the run cannot watch, so the user can watch it
or say in a line what it shows.
