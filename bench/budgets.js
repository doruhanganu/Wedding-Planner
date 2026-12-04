// Benchmarks and their budgets. Every benchmark builds its input in setup() (not timed) from the
// seeded generators, runs in run() (timed) and may return a small report; check() turns the
// report into failed checks (an empty list means OK).

import { generateEvents, seatingProblem } from '../gen/events.js';
import { generateBillingHistories } from '../gen/billing.js';
import { greedySeating, scoreSeating } from '../shared/seating.js';
import { computePlan } from '../shared/quantities.js';
import { replayBilling } from '../shared/billing.js';

const SEED = 1;

export const BENCHMARKS = [
  {
    name: 'gen.events',
    size: '200 events, 80-300 guests',
    budget: { ms: 150, mb: 300 },
    setup: () => null,
    run: () => {
      let guests = 0;
      for (const ev of generateEvents(SEED, { count: 200 })) guests += ev.guests.length;
      return { guests };
    },
  },
  {
    name: 'seating.greedy',
    size: '50 events of 300 guests',
    budget: { ms: 250, mb: 300 },
    setup: () => [...generateEvents(SEED, { count: 50, minGuests: 300, maxGuests: 300 })].map(seatingProblem),
    run: (problems) => {
      let feasible = 0;
      let cost = 0;
      for (const p of problems) {
        const s = scoreSeating(p, greedySeating(p));
        if (s.feasible) feasible += 1;
        cost += s.cost;
      }
      return { feasible, meanCost: Math.round(cost / problems.length) };
    },
    // The reference must at least give valid plans most of the time; the optimizer has to beat meanCost.
    check: (r) => (r.feasible >= 40 ? [] : [`only ${r.feasible}/50 valid plans`]),
  },
  {
    name: 'planner.reference',
    size: '10,000 weddings',
    budget: { ms: 250, mb: 300 },
    setup: () =>
      [...generateEvents(SEED, { count: 200, minGuests: 40, maxGuests: 400 })].map((ev) => ({
        wedding: { region: ev.region, totalBudget: ev.guests.length * 180, drinkMode: 'quantities', budgetPriorities: ['photo_video', 'music'] },
        slots: ev.slots,
      })),
    run: (inputs) => {
      let wine = 0;
      for (let i = 0; i < 10_000; i++) {
        const { wedding, slots } = inputs[i % inputs.length];
        const plan = computePlan(wedding, slots);
        wine += plan.slots[1].drinks?.wineBottles ?? 0;
      }
      return { wine };
    },
  },
  {
    name: 'billing.reference',
    size: '1,000 vendors x 1 year',
    budget: { ms: 500, mb: 300 },
    setup: () => [...generateBillingHistories(SEED, { vendors: 1000, years: 1 })],
    run: (histories) => {
      let charges = 0;
      let total = 0;
      for (const h of histories) {
        const r = replayBilling(h.events, '2028-01-01T00:00:00Z');
        charges += r.charges.length;
        for (const c of r.charges) total += c.amount;
      }
      return { charges, total };
    },
  },
];

/** Targets of later phases (see ROADMAP.md). Not run yet; they become BENCHMARKS when built. */
export const PLANNED = [
  { name: 'seating.optimize', target: 'phase 2: local search, 1000 guests < 2 s; 10k events of 300-1000 guests, cost <= 0.6 x greedy, 0 hard violations' },
  { name: 'seating.prove', target: 'phase 2: branch and price, proven gap <= 3% on >= 90 of 100 events of 1000 guests (20 s each, 4 cores)' },
  { name: 'seating.gala', target: 'phase 2: 5,000 guests, plan < 10 s, LP bound < 60 s' },
  { name: 'seating.reseat', target: 'phase 2: after 10% RSVP changes, cost within 1% of a full re-solve, <= 5% of guests moved' },
  { name: 'planner.montecarlo', target: 'phase 3: P95 quantities for a 10-slot wedding in < 50 ms (live recalculation); 1,000 weddings in < 10 s' },
  { name: 'billing.ledger', target: 'phase 4: 50k vendors x 10 years in < 60 s and < 2 GB; ledger balanced; no double charge' },
  { name: 'sync.merge', target: 'phase 5: merge 100k concurrent edits from 5 members in < 2 s; same result in any order' },
];
