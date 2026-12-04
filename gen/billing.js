// Deterministic generator of vendor billing histories: subscribe, cancel, subscribe again,
// and lead unlocks, over several years.
//
// Events are produced one vendor at a time, each vendor's events in time order. Vendors don't
// affect each other, so a replay can work vendor by vendor and nothing has to be sorted globally.
//
// Times are chosen to hit the hard cases on purpose: anchor days 29-31, starts and cancels around
// local midnight in America/Los_Angeles (07:00 UTC in summer, 08:00 UTC in winter), and cancels on
// the renewal day itself.

import { seededRandom, subSeed, intBetween, weighted } from '../shared/random.js';
import { VENDOR_TIERS } from '../shared/config.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * @returns Generator of { vendorId, tier, events: [{ at, type, vendorId, tier?, leadId? }] }
 */
export function* generateBillingHistories(seed, { vendors = 1000, years = 1, start = '2027-01-01T00:00:00Z' } = {}) {
  const startMs = Date.parse(start);
  const endMs = startMs + years * 365.25 * DAY;
  for (let v = 0; v < vendors; v++) {
    const rand = seededRandom(subSeed(seed, `vendor:${v}`));
    const vendorId = `ven_${seed}_${v}`;
    const tier = weighted(rand, VENDOR_TIERS.map((t, i) => [t.value, [50, 35, 15][i]]));
    const usesPlan = rand() < 0.45;
    const unlocksPerMonth = usesPlan ? intBetween(rand, 3, 15) : intBetween(rand, 0, 6);
    const events = [];
    let t = startMs + Math.floor(rand() * Math.min(365 * DAY, endMs - startMs));
    let subscribed = false;
    if (usesPlan) {
      t = trickyTime(rand, t);
      events.push({ at: iso(t), type: 'subscribe', vendorId, tier });
      subscribed = true;
    }
    let leadNo = 0;
    while (t < endMs) {
      // Next event: an unlock most of the time; sometimes a cancel or a new subscription.
      const gap = (30 * DAY) / Math.max(1, unlocksPerMonth);
      t += Math.floor(gap * (0.2 + rand() * 1.6));
      if (t >= endMs) break;
      const r = rand();
      if (subscribed && r < 0.015) {
        t = trickyTime(rand, t);
        events.push({ at: iso(t), type: 'cancel', vendorId });
        subscribed = false;
      } else if (!subscribed && r < 0.01) {
        t = trickyTime(rand, t);
        events.push({ at: iso(t), type: 'subscribe', vendorId, tier });
        subscribed = true;
      } else if (unlocksPerMonth > 0) {
        leadNo += 1;
        events.push({ at: iso(t), type: 'unlock', vendorId, tier, leadId: `${vendorId}_l${leadNo}` });
      }
    }
    yield { vendorId, tier, events };
  }
}

/** Moves a time to a hard spot one time in three: day 29-31, or the hours around Pacific midnight. */
function trickyTime(rand, t) {
  const r = rand();
  const d = new Date(t);
  if (r < 0.15) {
    const day = intBetween(rand, 29, 31);
    const moved = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), day, intBetween(rand, 0, 23), intBetween(rand, 0, 59));
    // Only keep it if the month really has that day.
    if (new Date(moved).getUTCDate() === day && moved > t - 31 * DAY) return Math.max(moved, t);
  } else if (r < 0.33) {
    const late = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), intBetween(rand, 5, 8), intBetween(rand, 0, 59), intBetween(rand, 0, 59));
    return Math.max(late, t); // never earlier than t, so events stay in time order
  }
  return t;
}

function iso(ms) {
  return new Date(ms).toISOString();
}
