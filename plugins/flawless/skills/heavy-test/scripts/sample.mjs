#!/usr/bin/env node
// Generated from shared/scripts/sample.mjs by tools/sync.mjs. Edit the source, not this copy.
// Pick a repeatable random sample of item ids, so a sampled check is the same on a rerun.
//
//   node sample.mjs <seed> <rate> <min> <id> ...
//
// Prints the chosen ids, one per line, in the order given. The sample size is the larger of
// <min> and <rate> times the count, rounded up, and all of them when there are <min> or fewer.
// The order comes from a SHA-256 of "<seed>:<id>", so the same seed (the recorded sha) and the
// same ids always give the same sample. Exit 2 on a usage error.
import { createHash } from 'node:crypto';

const [seed, rateArg, minArg, ...ids] = process.argv.slice(2);
const rate = Number(rateArg), min = Number(minArg);
if (!seed || !(rate >= 0 && rate <= 1) || !Number.isInteger(min) || min < 0) {
  console.error('usage: node sample.mjs <seed> <rate 0..1> <min> <id> ...');
  process.exit(2);
}
const unique = [...new Set(ids)];
const k = unique.length <= min ? unique.length : Math.min(unique.length, Math.max(min, Math.ceil(rate * unique.length)));
const rank = (id) => createHash('sha256').update(`${seed}:${id}`).digest('hex');
const chosen = new Set([...unique].sort((a, b) => (rank(a) < rank(b) ? -1 : 1)).slice(0, k));
for (const id of unique) if (chosen.has(id)) console.log(id);
