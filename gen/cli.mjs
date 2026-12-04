// Writes synthetic datasets as JSON lines (one event or one vendor history per line).
//
//   node gen/cli.mjs events  --seed 1 --count 100 [--min 80 --max 300] --out /tmp/wp/events.jsonl
//   node gen/cli.mjs billing --seed 1 --vendors 1000 [--years 1] --out /tmp/wp/billing.jsonl
//
// Output files may only go under data/ or the scratch folder (/tmp/wp on Linux). Lines are written
// as they are generated, so memory stays flat whatever the size.

import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { generateEvents } from './events.js';
import { generateBillingHistories } from './billing.js';
import { writablePath } from '../server/paths.js';

const [kind] = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const num = (name, fallback) => {
  const v = Number(arg(name, fallback));
  if (!Number.isInteger(v) || v < 0) {
    console.error(`${name} must be a whole number`);
    process.exit(2);
  }
  return v;
};

let items;
if (kind === 'events') {
  items = generateEvents(num('--seed', 1), { count: num('--count', 100), minGuests: num('--min', 80), maxGuests: num('--max', 300) });
} else if (kind === 'billing') {
  items = generateBillingHistories(num('--seed', 1), { vendors: num('--vendors', 1000), years: num('--years', 1) });
} else {
  console.error('Usage: node gen/cli.mjs events|billing --seed N ... --out FILE');
  process.exit(2);
}

let out;
try {
  out = writablePath(arg('--out', path.join('data', `${kind}.jsonl`)));
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
const stream = fs.createWriteStream(out);
const t0 = performance.now();
let n = 0;
for (const item of items) {
  n += 1;
  if (!stream.write(JSON.stringify(item) + '\n')) await once(stream, 'drain');
}
stream.end();
await once(stream, 'finish');
console.log(`${kind}: ${n} lines -> ${out} (${Math.round(performance.now() - t0)} ms)`);
