#!/bin/sh
# Generated from shared/scripts/copy-file.sh by tools/sync.mjs. Edit the source, not this copy.
# copy-file.sh: put one file on the macOS clipboard as a file, the way
# Finder's Copy does, so Cmd+V in a tracker comment or a PR attaches it.
#
#   copy-file.sh <absolute path of a file>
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


[ $# -eq 1 ] || usage
copy "$1"
