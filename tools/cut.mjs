// The maintainers' blocks of a shared source: its self-test, the line that runs it and the header line that
// describes it. They stay in the source under shared/, and tools/sync.mjs leaves them out of every copy, so
// nobody who installs the plugin downloads test code no run uses.
//
// A block is two lines and all between them, each marker alone on its line in the file's comment style:
//
//   // sync: leave out from here          # sync: leave out from here
//   // sync: leave out to here            # sync: leave out to here
//
// A file may hold several blocks, never one inside another. Never write a marker inside a string. Only a JavaScript
// or shell file takes one: tools/ship-check.mjs can read what is left of those.
import path from 'node:path';

const MARKER = 'sync: leave out';
// A marker, or a line that was meant as one.
export const LIKE_MARKER = /sync\W{0,3}leave\W{0,2}out/i;
const STYLE = { '.js': '//', '.mjs': '//', '.cjs': '//', '.sh': '#' };

// { text, problems }: the source without its blocks, and what is wrong with its markers, one line each.
export function cut(rel, src) {
  if (!LIKE_MARKER.test(src)) return { text: src, problems: [] };
  const c = STYLE[path.extname(rel)];
  const problems = [];
  const kept = [];
  let from = 0; // the line of the open block's start
  src.split('\n').forEach((line, i) => {
    const at = `shared/${rel}:${i + 1}`;
    const word = line.trim();
    if (c && word === `${c} ${MARKER} from here`) {
      if (from) problems.push(`${at}: a block starts inside the one of line ${from}`);
      from = i + 1;
    } else if (c && word === `${c} ${MARKER} to here`) {
      if (!from) problems.push(`${at}: a block ends that never started`);
      from = 0;
    } else {
      if (LIKE_MARKER.test(line)) problems.push(`${at}: ${c ? `a marker is a line of its own, "${c} ${MARKER} from here" or "${c} ${MARKER} to here"` : 'a file of this kind takes no marker'}`);
      if (from && i === 1 && line.startsWith('#!')) problems.push(`${at}: the #! line is inside a block`);
      if (!from) kept.push(line);
    }
  });
  if (from) problems.push(`shared/${rel}:${from}: a block starts and never ends`);
  return { text: kept.join('\n'), problems };
}
