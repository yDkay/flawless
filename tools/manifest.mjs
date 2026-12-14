// The shared-file manifest, read the way tools/sync.mjs reads it, for the tools that check the repo
// (tools/test.mjs, tools/check-refs.mjs): shared/manifest.json and shared/manifest.d/*.json merged into
// { "<path under shared/>": ["<skill>", ...] }, "_comment" keys left out.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export function readManifest(root) {
  const files = [path.join(root, 'shared', 'manifest.json')];
  const dir = path.join(root, 'shared', 'manifest.d');
  if (existsSync(dir)) for (const f of readdirSync(dir).sort()) if (f.endsWith('.json')) files.push(path.join(dir, f));
  const manifest = {};
  for (const f of files) {
    if (!existsSync(f)) continue;
    for (const [rel, targets] of Object.entries(JSON.parse(readFileSync(f, 'utf8')))) {
      if (rel.startsWith('_')) continue;
      manifest[rel] = [...new Set([...(manifest[rel] || []), ...targets])];
    }
  }
  return manifest;
}

// The plugin folder, as a repo path: the marketplace at the repo root lists it, and only it ships.
export const PLUGIN = 'plugins/flawless';

// Every copy the manifest generates, as a repo path with / separators: plugins/flawless/skills/<skill>/<path under shared/>.
export function generatedCopies(root) {
  const out = new Set();
  for (const [rel, skills] of Object.entries(readManifest(root))) for (const s of skills) out.add(`${PLUGIN}/skills/${s}/${rel}`);
  return out;
}
