<!-- Generated from shared/references/commands.md by tools/sync.mjs. Edit the source, not this copy. -->
# Commands that work on any Mac

Every shell command you run, and every script you write, follows this page. So does every subagent you send: the skill says how each one gets it.

The Bash tool runs commands in the user's own shell, with their profile loaded. That is zsh on most Macs and bash on some, and the bash macOS ships is version 3.2. The tools on the PATH are the BSD ones macOS ships, or GNU ones on a machine that puts Homebrew's first. Write each command so it works the same in all of them.

## Quoting

- Quote a word that starts with `=`. zsh reads `echo =====` as a command lookup, fails, and drops the rest of the call: nothing after it runs, and its output is lost. A separator is `echo '====='`.
- Quote every pattern meant for a command: `grep -r --include='*.ts'`, `find . -name '*.md'`. In zsh a bare glob that matches nothing stops its command with "no matches found", which is not an empty result. List files with `find` or `ls <folder>`, never `ls <folder>/*.md`.
- Write `${sha}:src/x.js`, never `$sha:src/x.js`: zsh reads a colon right after a variable as a modifier, and `:s` stops the whole call with "bad substitution". Put a revision that holds `^` or `~` in single quotes (`'<sha>^1'`).
- Put a branch name, or a path or ticket id made from one, in single quotes. A name that holds `'`, `$`, a backtick, `;`, `&` or `|` never goes into a command: name it to the user instead.

## Variables

- Never keep a command and its options in one variable (`P="$R/pw -s=a"; $P goto`). zsh does not split it, and looks for one long file name. Write the command out, or define a function: `pw() { "$R/pw" -s=a "$@"; }`.
- No shell arrays, `mapfile`, `declare -A` or `${x,,}`: zsh counts arrays from 1, and bash 3.2 has none of the others. Read lines with `while IFS= read -r line; do ...; done`.
- Print text that holds a backslash, or starts with a dash, with `printf '%s\n' "$x"`: zsh's `echo` reads backslashes and bash's does not.

## Tools

- The user's aliases and functions are loaded, so a short name may not be the tool you mean (`gs` is often `git status`, `cat` may be `bat`, `rm` may be `rm -i`). Run a tool whose name could be one as `command <tool>`.
- Use only the options BSD and GNU tools share. For anything else use `node`, which every run has (version 20 or newer), or `perl`: an in-place edit (`perl -pi -e 's/old/new/' <file>`, never `sed -i`), date math (`date -d` is GNU only), a regex with lookarounds (`grep -P` is GNU only), JSON (`jq` is missing on older macOS), and cutting lines off the end of output (`head -n -3` is GNU only).
- Missing on a stock Mac: `timeout` (bound a wait with the Bash tool's own timeout instead), `tac`, `nproc` (`sysctl -n hw.ncpu`), `stat -c` and `find -printf` (use `node`). Missing on older macOS: `md5sum` (`md5 -q`) and `sha256sum` (`shasum -a 256`).
- When the last step of a command is a check that may find nothing (`grep`, `test -e`, `diff`, `ls <path>`), end it with `|| echo 'none'`, so a normal "no" reads as output, not as a failed call.

## Python

- To check a file the app made or the run needs (a PDF, a Word or Excel file, an image), use `~/qa/.runtime/python/bin/python3 -I`. `/flawless:setup` makes it, with pypdf, pdfplumber, pypdfium2 (it renders a page to an image), reportlab, Pillow, openpyxl and python-docx. Its packages load under `-I`, which hides any package installed with `pip install --user`.
- Any other `python3` gives you the standard library only: import nothing else from it, and never install a package during a run. When `~/qa/.runtime/python` is missing, check the file another way (with `node`, or in the browser), or say what was not checked and that `/flawless:setup` adds the tools.

## Database reads

- Before a query names a table or a column, look the names up, in one query for every table you need: `information_schema.columns` on PostgreSQL, MySQL and SQL Server, `pragma table_info('<table>')` on SQLite. Run it the way the config's `data.dbRead` runs a query. A model's name in the code is often not its table's name, and PostgreSQL needs double quotes around a name with capitals (`"UserAccounts"`).
