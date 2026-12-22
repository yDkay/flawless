#!/usr/bin/env node
// A helper Flawless took back, the 1.0.0 watchNotices (tools/tests/fixtures/watchNotices-1.0.0.js), wherever a saved copy
// of it could still judge, with no browser: the builder (page-script.mjs module) refuses it from a kept library or a
// run's lib/ and leaves the script as it was, and `helpers` marks it; the clip runner gives a script an older build
// pasted it into a SCRIPT ERROR that names it, before any browser starts; replay.mjs refresh names that script. The
// watchNotices setup ships now is not taken back, and a script built from it is not named.
//
//   node tools/tests/retired-helpers.mjs --self-test
//
// It runs the shared/scripts sources in a temporary folder it removes, with QA_HOME inside it.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (process.argv[2] !== '--self-test') {
  console.error('usage: node tools/tests/retired-helpers.mjs --self-test');
  process.exit(2);
}
const scripts = path.join(root, 'shared', 'scripts');
const starters = path.join(root, 'shared', 'starter-helpers');
const OLD = readFileSync(path.join(root, 'tools', 'tests', 'fixtures', 'watchNotices-1.0.0.js'), 'utf8');
const { retiredHelper, retiredInScript } = await import(pathToFileURL(path.join(scripts, 'qa-config.mjs')).href);

const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'retired-helpers-')));
const env = { ...process.env, QA_HOME: path.join(tmp, 'qa'), HOME: path.join(tmp, 'home'), TMPDIR: tmp };
delete env.QA_CONFIG;
const run = (file, args) => { const r = spawnSync(process.execPath, [path.join(scripts, file), ...args], { cwd: tmp, env, encoding: 'utf8' }); return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` }; };
let good = true;
const report = (name, ok, detail) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${String(detail).trim()}`); } };
try {
  // A kept library as 1.0.0's setup left it, and one as this version's leaves it.
  const oldLib = path.join(tmp, 'old-library');
  const newLib = path.join(tmp, 'new-library');
  mkdirSync(oldLib);
  writeFileSync(path.join(oldLib, 'watchNotices.js'), OLD);
  cpSync(path.join(starters, 'noticesSeen.js'), path.join(oldLib, 'noticesSeen.js'));
  mkdirSync(newLib);
  for (const f of ['watchNotices.js', 'noticesSeen.js']) cpSync(path.join(starters, f), path.join(newLib, f));
  const ticket = path.join(env.QA_HOME, 'p', 'tickets', 'T-1');
  const repros = path.join(ticket, 'repros');
  mkdirSync(repros, { recursive: true });
  const body = (n) => `// T-1 defect ${n}: a save says Save failed.
export default {
  kind: 'bug',
  title: 'Defect ${n}: a save says Save failed',
  steps: ['Save'],
  expected: 'A "Saved" notice shows',
  actual: 'It says Save failed',
  start: '/',
  run: async ({ page, step, check, expect }) => {
    await step('Save', async () => { expect(await watchNotices(page)).toBe('watching'); });
    await check('A "Saved" notice shows', async () => { await expect.poll(async () => (await noticesSeen(page)).map((x) => x.text)).toContain('Saved'); });
  },
};
`;
  const pasted = (text) => text.split('\n').filter((l) => !l.startsWith('// check:')).join('\n').trim();
  const d1 = path.join(repros, 'defect-1.mjs');
  writeFileSync(d1, body(1));
  const b1 = run('page-script.mjs', ['module', d1, '--library', oldLib]);
  report('module refuses the 1.0.0 watchNotices from a kept library', b1.code === 1 && /^RETIRED defect-1\.mjs: helpers\/page\/watchNotices\.js is a helper Flawless took back, the 1\.0\.0 version, .*: write that part in the script under another name, or ask the user to run \/flawless:setup and say yes to Warm up again \(it fits the new one\), then build again$/m.test(b1.out), `exit ${b1.code}: ${b1.out}`);
  report('and leaves the script as it was', readFileSync(d1, 'utf8') === body(1), 'the script changed');
  // A run folder from before the fix: its lib/ holds the 1.0.0 helper, which --run pastes first.
  const runDir = path.join(tmp, 'run');
  mkdirSync(path.join(runDir, 'lib'), { recursive: true });
  writeFileSync(path.join(runDir, 'lib', 'watchNotices.js'), pasted(OLD));
  const b0 = run('page-script.mjs', ['module', d1, '--run', runDir, '--library', newLib]);
  report("and from a run's lib/, saying what to do instead", b0.code === 1 && /^RETIRED defect-1\.mjs: lib\/watchNotices\.js is a helper Flawless took back, .*: write that part in the script under another name, or ask the user to run \/flawless:setup and say yes to Warm up again, then build without --run$/m.test(b0.out) && readFileSync(d1, 'utf8') === body(1), `exit ${b0.code}: ${b0.out}`);
  const h1 = run('page-script.mjs', ['helpers', '--library', oldLib]);
  report('helpers marks it', h1.code === 0 && /^helpers\/page\/watchNotices\.js: .*\(Flawless took it back: never pasted; setup's warm-up fits the new one\)$/m.test(h1.out) && !/noticesSeen\.js: .*took it back/.test(h1.out), h1.out);
  report('the watchNotices setup ships now is not taken back, the 1.0.0 one is', [retiredHelper('watchNotices', readFileSync(path.join(starters, 'watchNotices.js'), 'utf8')), Boolean(retiredHelper('watchNotices', OLD))].join() === ',true', 'wrong answer');
  const b2 = run('page-script.mjs', ['module', d1, '--library', newLib]);
  report("a script built from this version's starter is built with it, and holds no helper taken back", b2.code === 0 && /^const watchNotices = /m.test(readFileSync(d1, 'utf8')) && retiredInScript(readFileSync(d1, 'utf8')).length === 0, `exit ${b2.code}: ${b2.out}`);

  // defect-2 as an older page-script.mjs built it: the 1.0.0 helper pasted, as the block holds it.
  const d2 = path.join(repros, 'defect-2.mjs');
  const [head, ...rest] = body(2).split('\n');
  writeFileSync(d2, [head, '// ---- helpers pasted by page-script.mjs from the kept library: never edit them here, build the script again ----', pasted(OLD), pasted(readFileSync(path.join(starters, 'noticesSeen.js'), 'utf8')), '// ---- end of pasted helpers ----', ...rest].join('\n'));
  report('retiredInScript finds it in the pasted block', retiredInScript(readFileSync(d2, 'utf8')).map((x) => x.name).join() === 'watchNotices', 'not found');
  const r2 = run('clip-runner.mjs', [d2, '--replay', `--out=${path.join(tmp, 'out')}`]);
  report('the clip runner gives that script a SCRIPT ERROR that names the helper, before any browser starts', r2.code === 2 && /^RESULT: SCRIPT ERROR$/m.test(r2.out) && /^DETAIL: its pasted watchNotices is a helper Flawless took back, the 1\.0\.0 version, .*: once the user has run \/flawless:setup and said yes to Warm up again, build the script again with page-script\.mjs module/m.test(r2.out), `exit ${r2.code}: ${r2.out}`);

  // refresh names the script, and only that one.
  const inst = run('replay.mjs', ['install', ticket]);
  const ref = run('replay.mjs', ['refresh', ticket]);
  report('replay.mjs refresh names the script that holds it, and only that one', inst.code === 0 && ref.code === 0 && /^CURRENT: /m.test(ref.out) && /^RETIRED: defect-2\.mjs holds watchNotices, a helper Flawless took back \(the 1\.0\.0 version, .*\): its replay is a SCRIPT ERROR until it is built again with page-script\.mjs module, once the user has run \/flawless:setup and said yes to Warm up again$/m.test(ref.out) && !/defect-1\.mjs/.test(ref.out), `${inst.out}\n${ref.out}`);
} catch (e) {
  good = false;
  console.log(`FAIL the self-test stopped: ${e.stack || e.message}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(good ? 'all passed' : 'some failed');
process.exit(good ? 0 : 1);
