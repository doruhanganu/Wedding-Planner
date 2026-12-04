// Benchmark runner with time and memory budgets.
//
//   npm run bench               all benchmarks, median of 5 runs
//   npm run bench -- --quick    median of 3 runs
//   npm run bench -- seating    only benchmarks whose name contains "seating"
//
// Each benchmark has a budget (median milliseconds, and peak RSS in MB). A breach prints FAIL and
// the process exits with code 1. Results are also written to bench-results/<timestamp>.json.
// Budgets were set for the reference implementations on a 4-core, 16 GB machine with Node 22.
// The targets of the later phases are listed in bench/budgets.js as `planned` and are not run yet.

import fs from 'node:fs';
import path from 'node:path';
import { BENCHMARKS, PLANNED } from './budgets.js';
import { ROOT } from '../server/paths.js';

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const filter = args.find((a) => !a.startsWith('--'));
const runs = quick ? 3 : 5;

const results = [];
let failed = 0;
for (const bench of BENCHMARKS) {
  if (filter && !bench.name.includes(filter)) continue;
  const input = bench.setup();
  const times = [];
  let peak = process.memoryUsage().rss;
  let report = null;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    report = bench.run(input);
    times.push(performance.now() - t0);
    // Sampled after each run (run() is synchronous, so a timer would never fire during it).
    // Garbage is not collected first, so this over-estimates rather than misses a peak.
    peak = Math.max(peak, process.memoryUsage().rss);
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  const peakMb = Math.round(peak / 1048576);
  const timeOk = median <= bench.budget.ms;
  const memOk = peakMb <= bench.budget.mb;
  const checks = bench.check ? bench.check(report) : [];
  const ok = timeOk && memOk && checks.length === 0;
  if (!ok) failed += 1;
  results.push({ name: bench.name, size: bench.size, medianMs: round(median), minMs: round(times[0]), maxMs: round(times.at(-1)), peakMb, budget: bench.budget, ok, report, checks });
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${bench.name.padEnd(24)} ${String(round(median)).padStart(9)} ms (budget ${bench.budget.ms})` +
      `  ${String(peakMb).padStart(5)} MB (budget ${bench.budget.mb})  ${bench.size}` +
      (report ? `\n      ${JSON.stringify(report)}` : '') +
      checks.map((c) => `\n      check failed: ${c}`).join(''),
  );
}
for (const p of PLANNED) console.log(`plan  ${p.name.padEnd(24)} ${p.target}`);

const dir = path.join(ROOT, 'bench-results');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), node: process.version, quick, runs, results }, null, 2) + '\n');
console.log(`\n${results.length - failed}/${results.length} within budget. Results: ${path.relative(ROOT, file)}`);
process.exit(failed ? 1 : 0);

function round(x) {
  return Math.round(x * 10) / 10;
}
