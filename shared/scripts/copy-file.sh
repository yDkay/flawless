#!/bin/sh
# copy-file.sh: put one file on the macOS clipboard as a file, the way
# Finder's Copy does, so Cmd+V in a tracker comment or a PR attaches it.
#
#   copy-file.sh <absolute path of a file>
# sync: leave out from here
#   copy-file.sh --self-test
# sync: leave out to here
#
# Only the user runs it: a skill prints the line, in a block the desktop app
# gives a Run button, and never runs it itself. It replaces whatever the
# clipboard held with that one file.
# Refuses anything but one absolute path of an existing regular file (exit 2).
# Where the system is not macOS, or has no osascript, it prints one line
# saying so and where the file is (exit 1). Prints one line on success, one
# plain line and exit 1 when the clipboard refused the file.
# FLAWLESS_PASTEBOARD=<name> writes the pasteboard of that name instead of
# the clipboard. It is for the self-test, which never writes the clipboard.
set -u

usage() { grep '^#   copy-file.sh ' "$0" | sed 's/^#  //' >&2; exit 2; }

# The path goes to osascript as an argument, never into the script's text.
JXA='ObjC.import("AppKit");
function run(argv) {
  var pb = argv[1] ? $.NSPasteboard.pasteboardWithName(argv[1]) : $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  if (!pb.writeObjects($([$.NSURL.fileURLWithPath(argv[0])]))) throw new Error("the pasteboard did not take the file");
}'

copy() {
  f=$1 name=${1##*/}
  case "$f" in /*) ;; *) echo "Give the file's absolute path: $f" >&2; exit 2;; esac
  if [ -L "$f" ] || [ ! -f "$f" ]; then echo "Not a file: $f" >&2; exit 2; fi
  if [ "$(uname -s 2>/dev/null)" != Darwin ] || ! command -v osascript >/dev/null 2>&1; then
    echo "Copying a file to the clipboard works on macOS only. The file is at $f"
    exit 1
  fi
  if err=$(osascript -l JavaScript -e "$JXA" "$f" "${FLAWLESS_PASTEBOARD:-}" 2>&1 >/dev/null); then
    echo "$name is on the clipboard: Cmd+V pastes it as a file."
    exit 0
  fi
  echo "Could not put $name on the clipboard: $(printf '%s\n' "$err" | tail -n 1)"
  exit 1
}

# sync: leave out from here
self_test() {
  t=$(mktemp -d) || exit 2
  fail=0
  me=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
  # Every run below writes this named pasteboard, never the clipboard.
  FLAWLESS_PASTEBOARD=flawless-copy-file-self-test-$$
  export FLAWLESS_PASTEBOARD
  # want: name, wanted exit, text wanted in the output, args...
  want() {
    name=$1 code=$2 text=$3; shift 3
    got=$(sh "$me" "$@" 2>&1); c=$?
    if [ "$c" != "$code" ]; then echo "FAIL $name (exit $c, want $code: $got)"; fail=1; return; fi
    case "$got" in *"$text"*) echo "ok   $name";; *) echo "FAIL $name ('$got' lacks '$text')"; fail=1;; esac
  }
  f="$t/it's a clip.mp4"
  echo data > "$f"
  mkdir "$t/dir"
  ln -s "$f" "$t/link.mp4"
  want 'no argument is a usage error' 2 'copy-file.sh <absolute path'
  want 'two arguments are a usage error' 2 'copy-file.sh <absolute path' "$f" "$f"
  want 'a relative path is refused' 2 "Give the file's absolute path" 'clip.mp4'
  want 'a missing file is refused' 2 'Not a file' "$t/gone.mp4"
  want 'a folder is refused' 2 'Not a file' "$t/dir"
  want 'a link is refused' 2 'Not a file' "$t/link.mp4"
  mkdir "$t/bin"
  printf '#!/bin/sh\necho Linux\n' > "$t/bin/uname" && chmod +x "$t/bin/uname"
  got=$(PATH="$t/bin:$PATH" sh "$me" "$f" 2>&1); c=$?
  case "$c:$got" in "1:Copying a file to the clipboard works on macOS only. The file is at $f") echo 'ok   not macOS: one line with the path';;
    *) echo "FAIL not macOS (exit $c: $got)"; fail=1;; esac
  if [ "$(uname -s)" != Darwin ] || ! command -v osascript >/dev/null 2>&1; then
    echo 'skip the pasteboard write: not macOS'
  else
    want 'a file goes on the pasteboard' 0 "it's a clip.mp4 is on the clipboard: Cmd+V pastes it as a file." "$f"
    back=$(osascript -l JavaScript -e 'ObjC.import("AppKit");
function run(argv) {
  var pb = $.NSPasteboard.pasteboardWithName(argv[0]);
  var u = pb.stringForType("public.file-url");
  var p = u.isNil() ? "" : ObjC.unwrap($.NSURL.URLWithString(u).path);
  pb.releaseGlobally;
  return p;
}' "$FLAWLESS_PASTEBOARD" 2>/dev/null)
    if [ "$back" = "$(cd "$t" && pwd -P)/it's a clip.mp4" ] || [ "$back" = "$f" ]; then echo 'ok   the pasteboard holds the file as a file URL'
    else echo "FAIL the pasteboard holds '$back', not the file"; fail=1; fi
  fi
  rm -rf "$t"
  [ $fail = 0 ] && echo 'all passed'
  exit $fail
}
# sync: leave out to here

# sync: leave out from here
[ "${1:-}" = --self-test ] && self_test
# sync: leave out to here
[ $# -eq 1 ] || usage
copy "$1"
