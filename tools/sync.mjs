#!/usr/bin/env node
// Copy every file in shared/ into the skills that use it, so each skill folder works on its own.
// The map lives in shared/manifest.json and shared/manifest.d/*.json, merged:
// { "<path under shared/>": ["<skill>", ...] }.
// Each copy lands at the same relative path inside the skill folder (shared/scripts/x -> <skill>/scripts/x)
// and carries a one-line header naming its source. A copy is its source without the marked blocks (the self-tests:
// tools/cut.mjs has the two markers). A marker with no partner, or one block inside another, stops both modes
// before anything is written.
//
//   node tools/sync.mjs           write every copy
//   node tools/sync.mjs --check   change nothing; exit 1 when a copy is missing, differs from its source
//                                 without the marked blocks, or carries the header but is no longer listed in the manifest
//
// Both modes also write (or check) each eval case's scaffold.sh from its source in tools/eval-scaffolds/,
// with the flag values tools/eval-scaffolds/map.json gives the case, and a header line after the shebang.
//
// Both modes also keep .gitattributes at the repo root, which marks every generated copy
// linguist-generated=true, so a code host folds them in diffs. The file is this script's own, written whole
// from the manifest and the scaffold map; --check fails when it is missing or out of date.
//
// Both modes also write (or check) the plugin folder's README.md, a copy of the README.md at the repo root:
// the plugin directory shows the README inside the plugin folder as the listing, and people who install the
// plugin get only that folder, so each link to another file of the repo becomes a link to it on GitHub.
//
// Both modes also check the one hand copy: shared/scripts/local-guard.cjs carries the loader's localhost
// rule (NON_LOCAL and isLocalHost of qa-config.mjs), since the Playwright CLI loads it with require() and
// no loader beside it; exit 1 when the two disagree. The loader imports the guard's browser-wide stop from
// it, so every skill that gets qa-config.mjs must get local-guard.cjs too; exit 1 when one does not.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, chmodSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cut } from './cut.mjs';
import { PLUGIN } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const MARK = 'Generated from shared/';

function skillDirs() {
  const out = {};
  const skills = path.join(root, PLUGIN, 'skills');
  for (const s of readdirSync(skills)) {
    const dir = path.join(skills, s);
    if (statSync(dir).isDirectory()) out[s] = dir;
  }
  return out;
}

function header(rel) {
  const note = `${MARK}${rel} by tools/sync.mjs. Edit the source, not this copy.`;
  const ext = path.extname(rel);
  if (ext === '.md') return { line: `<!-- ${note} -->`, shebang: false };
  if (['.sh', '.py', '.bash'].includes(ext)) return { line: `# ${note}`, shebang: true };
  if (['.js', '.mjs', '.cjs', '.ts'].includes(ext)) return { line: `// ${note}`, shebang: true };
  return null; // .json and other formats are copied byte for byte
}

function render(rel, src) {
  const h = header(rel);
  if (!h) return src;
  if (h.shebang && src.startsWith('#!')) {
    const nl = src.indexOf('\n');
    return src.slice(0, nl + 1) + h.line + '\n' + src.slice(nl + 1);
  }
  return h.line + '\n' + src;
}

function walk(dir) {
  const files = [];
  for (const e of readdirSync(dir)) {
    const full = path.join(dir, e);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const manifest = {};
const manifestFiles = [path.join(root, 'shared', 'manifest.json')];
const manifestDir = path.join(root, 'shared', 'manifest.d');
if (existsSync(manifestDir)) for (const f of readdirSync(manifestDir).sort()) if (f.endsWith('.json')) manifestFiles.push(path.join(manifestDir, f));
for (const f of manifestFiles) {
  if (!existsSync(f)) continue;
  for (const [rel, targets] of Object.entries(JSON.parse(readFileSync(f, 'utf8')))) {
    if (rel.startsWith('_')) continue;
    manifest[rel] = [...new Set([...(manifest[rel] || []), ...targets])];
  }
}
const skills = skillDirs();
const problems = [];
// Every source without its marked blocks, before the first write: a wrong marker writes nothing.
const texts = {};
for (const rel of Object.keys(manifest)) {
  const srcPath = path.join(root, 'shared', rel);
  if (!existsSync(srcPath)) continue; // named below
  const c = cut(rel, readFileSync(srcPath, 'utf8'));
  texts[rel] = c.text;
  problems.push(...c.problems);
}
if (problems.length) {
  console.error(`${check ? 'sync check failed' : 'sync wrote nothing'}, the markers of tools/cut.mjs are wrong:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
const expected = new Set();
let written = 0;

for (const [rel, targets] of Object.entries(manifest)) {
  if (rel.startsWith('_')) continue; // "_comment" keys
  const srcPath = path.join(root, 'shared', rel);
  if (!existsSync(srcPath)) { problems.push(`manifest lists shared/${rel}, which does not exist`); continue; }
  const want = render(rel, texts[rel]);
  const mode = statSync(srcPath).mode;
  for (const skill of targets) {
    const dir = skills[skill];
    if (!dir) { problems.push(`manifest names skill "${skill}" for shared/${rel}, but no such skill folder exists`); continue; }
    const dest = path.join(dir, rel);
    expected.add(dest);
    const have = existsSync(dest) ? readFileSync(dest, 'utf8') : null;
    if (have === want) continue;
    if (check) {
      problems.push(have === null ? `missing copy: ${path.relative(root, dest)}` : `copy differs from shared/${rel}: ${path.relative(root, dest)} (edit shared/${rel}, then run node tools/sync.mjs)`);
    } else {
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, want);
      chmodSync(dest, mode & 0o777);
      written++;
    }
  }
}

// A file that carries the generated header but is no longer listed is stale.
for (const dir of Object.values(skills)) {
  for (const f of walk(dir)) {
    if (expected.has(f)) continue;
    const head = readFileSync(f, 'utf8').split('\n', 3).join('\n');
    if (head.includes(MARK)) problems.push(`stale generated copy (not in shared/manifest.json): ${path.relative(root, f)}`);
  }
}

// The eval scaffolds: each case's evals/<case>/scaffold.sh is made from one source in tools/eval-scaffolds/,
// with the flag values tools/eval-scaffolds/map.json gives that case (a flag is a `NAME=value` line at the
// top of the source), and a header line after the shebang.
const SCAFFOLDS = path.join(root, 'tools', 'eval-scaffolds');
const SCAFFOLD_MARK = 'Generated from tools/eval-scaffolds/';
const scaffoldMap = path.join(SCAFFOLDS, 'map.json');
const scaffolds = new Set();
if (existsSync(scaffoldMap)) {
  for (const [caseDir, spec] of Object.entries(JSON.parse(readFileSync(scaffoldMap, 'utf8')))) {
    if (caseDir.startsWith('_')) continue;
    const where = `tools/eval-scaffolds/map.json, case ${caseDir}`;
    // A case is <skill>/<case> under evals/ and a source a plain file name here, so no entry reaches outside.
    if (!/^[\w.-]+\/[\w.-]+$/.test(caseDir) || caseDir.split('/').some((p) => /^\.+$/.test(p))) { problems.push(`${where}: a case is written <skill>/<case>`); continue; }
    const srcPath = path.join(SCAFFOLDS, String(spec?.source));
    if (!existsSync(path.join(root, 'evals', caseDir))) { problems.push(`${where}: no folder evals/${caseDir}`); continue; }
    const dest = path.join(root, 'evals', caseDir, 'scaffold.sh');
    expected.add(dest);
    scaffolds.add(dest);
    if (!/^[\w-]+(\.[\w-]+)*$/.test(String(spec?.source))) { problems.push(`${where}: the source is a file name in tools/eval-scaffolds/, not ${spec?.source}`); continue; }
    if (!spec?.source || !existsSync(srcPath)) { problems.push(`${where}: no source tools/eval-scaffolds/${spec?.source}`); continue; }
    let text = readFileSync(srcPath, 'utf8');
    let bad = false;
    for (const [flag, value] of Object.entries(spec.flags || {})) {
      const lines = /^[A-Z][A-Z0-9_]*$/.test(flag) ? text.match(new RegExp(`^${flag}=`, 'gm')) || [] : [];
      if (!/^[A-Z][A-Z0-9_]*$/.test(flag) || !/^[\w.-]+$/.test(String(value)) || lines.length !== 1) {
        problems.push(`${where}: flag ${flag}=${value} needs one line ${flag}=<value> in ${spec.source} (found ${lines.length}) and a plain value`);
        bad = true;
        continue;
      }
      text = text.replace(new RegExp(`^(${flag}=)\\S*`, 'm'), (m, set) => `${set}${value}`);
    }
    if (bad) continue;
    if (!text.startsWith('#!')) { problems.push(`${where}: ${spec.source} does not start with a #! line`); continue; }
    const nl = text.indexOf('\n');
    const want = `${text.slice(0, nl + 1)}# ${SCAFFOLD_MARK}${spec.source} by tools/sync.mjs, with the flags map.json there gives this case. Edit those, not this copy.\n${text.slice(nl + 1)}`;
    const have = existsSync(dest) ? readFileSync(dest, 'utf8') : null;
    // The executable bit is part of the copy too: git records it, and a case's script runs by it.
    const exec = (f) => (statSync(f).mode & 0o111) !== 0;
    if (have === want && exec(dest) === exec(srcPath)) continue;
    if (check) {
      problems.push(have === null ? `missing scaffold: ${path.relative(root, dest)}`
        : have !== want ? `scaffold differs from tools/eval-scaffolds/${spec.source}: ${path.relative(root, dest)} (edit the source or map.json, then run node tools/sync.mjs)`
          : `scaffold's executable bit differs from tools/eval-scaffolds/${spec.source}: ${path.relative(root, dest)} (run node tools/sync.mjs)`);
    } else {
      writeFileSync(dest, want);
      chmodSync(dest, statSync(srcPath).mode & 0o777);
      written++;
    }
  }
}
// A scaffold that carries the header but is no longer in the map is stale.
for (const skill of existsSync(path.join(root, 'evals')) ? readdirSync(path.join(root, 'evals')) : []) {
  const dir = path.join(root, 'evals', skill);
  if (skill === 'results' || !statSync(dir).isDirectory()) continue;
  for (const c of readdirSync(dir)) {
    const f = path.join(dir, c, 'scaffold.sh');
    if (scaffolds.has(f) || !existsSync(f)) continue;
    if (readFileSync(f, 'utf8').split('\n', 3).join('\n').includes(SCAFFOLD_MARK)) problems.push(`stale generated scaffold (not in tools/eval-scaffolds/map.json): ${path.relative(root, f)}`);
  }
}

// The plugin folder's README.md, from the README.md at the repo root. A link with no scheme and no leading #
// names a file of the repo: an image becomes its raw file on GitHub, any other link its page there.
const REPO_URL = 'https://github.com/yDkay/flawless';
const README_MARK = 'Generated from README.md';
const readmeSrc = path.join(root, 'README.md');
const readmeDest = path.join(root, PLUGIN, 'README.md');
if (!existsSync(readmeSrc)) problems.push('missing README.md at the repo root: the plugin folder needs a README');
else {
  expected.add(readmeDest);
  const body = readFileSync(readmeSrc, 'utf8').replace(/(!?)\[([^\]]*)\]\((?![a-z][a-z0-9+.-]*:|#)([^)\s]+)\)/gi,
    (m, bang, label, target) => `${bang}[${label}](${REPO_URL}/${bang ? 'raw' : 'blob'}/main/${target.replace(/^\.\//, '')})`);
  const want = `<!-- ${README_MARK} by tools/sync.mjs, with each link to a file of the repo made a GitHub link. Edit the README at the repo root, not this copy. -->\n${body}`;
  const have = existsSync(readmeDest) ? readFileSync(readmeDest, 'utf8') : null;
  if (have !== want) {
    if (check) problems.push(have === null ? `missing copy: ${path.relative(root, readmeDest)}` : `copy differs from README.md: ${path.relative(root, readmeDest)} (edit README.md, then run node tools/sync.mjs)`);
    else { writeFileSync(readmeDest, want); written++; }
  }
}

// .gitattributes: every generated copy, by its path in the repo.
const attrFile = path.join(root, '.gitattributes');
const generatedPaths = [...expected].map((f) => path.relative(root, f).split(path.sep).join('/')).sort();
const odd = generatedPaths.filter((p) => /[\s*?[\\"]/.test(p));
if (odd.length) problems.push(`.gitattributes cannot name these paths as they are written: ${odd.join(', ')}`);
const attrs = [
  '# Written by tools/sync.mjs from shared/manifest.json, shared/manifest.d/*.json and tools/eval-scaffolds/map.json:',
  '# do not edit it by hand.',
  '# Each path below is a generated copy: edit its source, then run node tools/sync.mjs.',
  ...generatedPaths.map((p) => `${p} linguist-generated=true`),
  '',
].join('\n');
const haveAttrs = existsSync(attrFile) ? readFileSync(attrFile, 'utf8') : null;
if (haveAttrs !== attrs) {
  if (check) problems.push(haveAttrs === null ? 'missing .gitattributes (run node tools/sync.mjs)' : '.gitattributes is out of date (run node tools/sync.mjs)');
  else { writeFileSync(attrFile, attrs); written++; }
}

// The hand copy of the localhost rule.
const guardFile = path.join(root, 'shared', 'scripts', 'local-guard.cjs');
const loaderFile = path.join(root, 'shared', 'scripts', 'qa-config.mjs');
if (existsSync(guardFile) && existsSync(loaderFile)) {
  const guard = createRequire(import.meta.url)(guardFile);
  const loader = await import(pathToFileURL(loaderFile).href);
  if (String(guard.NON_LOCAL) !== String(loader.NON_LOCAL)) {
    problems.push("shared/scripts/local-guard.cjs: NON_LOCAL differs from qa-config.mjs's; copy the loader's rule");
  }
  const hosts = ['localhost', 'LOCALHOST', '127.0.0.1', '[::1]', '::1', 'app.localhost', 'localhost.', 'localhost.example.com', 'example.com', '127.0.0.2', '0.0.0.0', ''];
  const differ = hosts.filter((h) => guard.isLocalHost(h) !== loader.isLocalHost(h));
  if (differ.length) problems.push(`shared/scripts/local-guard.cjs: isLocalHost differs from qa-config.mjs's for ${differ.map((h) => JSON.stringify(h)).join(', ')}`);
}
const unguarded = (manifest['scripts/qa-config.mjs'] || []).filter((s) => !(manifest['scripts/local-guard.cjs'] || []).includes(s));
if (unguarded.length) problems.push(`the manifest gives qa-config.mjs without local-guard.cjs, which it imports, to ${unguarded.join(', ')}: list local-guard.cjs for them too`);

if (problems.length) {
  console.error((check ? 'sync check failed:\n  ' : 'sync problems:\n  ') + problems.join('\n  '));
  process.exit(1);
}
console.log(check ? 'sync check: every shared copy matches its source, without the marked blocks' : `sync: ${written} file(s) written`);
