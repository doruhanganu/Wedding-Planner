// Vendor billing, reference version (simulated: no real payments, nothing leaves the machine).
//
// Rules:
//   - A monthly plan renews on the same calendar day as the day it started (the anchor day).
//     If a month has no such day (31st, 30th, 29th), it renews on that month's last day, and goes
//     back to the anchor day the month after (anchor 31: Jan 31, Feb 28, Mar 31, Apr 30 ...).
//   - Canceling before 00:00 of the renewal day stops the next charge; access lasts until then.
//     Canceling at or after 00:00 of the renewal day is too late: that month is charged and
//     access lasts until the next renewal day.
//   - Subscribing again after a cancel starts a new anchor on the new start day.
//   - Unlocking a lead costs the tier's lead price, or nothing while a plan is active.
//
// Known gaps of this version (ROADMAP phase 4 builds the real engine):
//   - "00:00" is midnight UTC. It must be midnight in America/Los_Angeles (Pacific Time), including the DST days.
//   - Charges are a flat list, not a double-entry ledger; refunds and referral credit don't exist.
//   - It replays all events every time; there is no idempotency key, so a repeated event charges twice.

import { VENDOR_TIERS } from './config.js';

export function tierInfo(tier) {
  const t = VENDOR_TIERS.find((x) => x.value === tier);
  if (!t) throw new Error(`Unknown tier: ${tier}`);
  return t;
}

export function daysInMonth(year, month0) {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** "YYYY-MM-DD" of the renewal in the month `monthsAfter` months after (year, month0). */
export function renewalDate(anchorDay, year, month0, monthsAfter) {
  const total = year * 12 + month0 + monthsAfter;
  const y = Math.floor(total / 12);
  const m = total % 12;
  const d = Math.min(anchorDay, daysInMonth(y, m));
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Midnight (UTC in this version) that starts the given "YYYY-MM-DD". */
export function dayStart(dateStr) {
  return Date.parse(`${dateStr}T00:00:00Z`);
}

export function dateOf(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Replays billing events and returns every charge up to `until`.
 * events: [{ at: ISO time, type: 'subscribe'|'cancel'|'unlock', vendorId, tier?, leadId? }]
 * Returns { charges: [{ vendorId, kind: 'subscription'|'lead', amount, at, periodEnd?, leadId? }], subscriptions }
 */
export function replayBilling(events, until) {
  const untilMs = Date.parse(until);
  const subs = new Map(); // vendorId -> { tier, anchorDay, startYear, startMonth0, nextIndex, cancelAt, status, accessUntil }
  const charges = [];
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  for (const ev of sorted) {
    const at = Date.parse(ev.at);
    if (at > untilMs) break;
    renewUntil(at);
    const sub = subs.get(ev.vendorId);
    if (ev.type === 'subscribe') {
      if (sub && sub.status === 'active') continue; // already subscribed: ignored
      const tier = tierInfo(ev.tier);
      const start = new Date(at);
      const s = {
        vendorId: ev.vendorId,
        tier: ev.tier,
        anchorDay: start.getUTCDate(),
        startYear: start.getUTCFullYear(),
        startMonth0: start.getUTCMonth(),
        nextIndex: 1,
        status: 'active',
        canceledAt: null,
      };
      s.accessUntil = renewalDate(s.anchorDay, s.startYear, s.startMonth0, 1);
      subs.set(ev.vendorId, s);
      charges.push({ vendorId: ev.vendorId, kind: 'subscription', amount: tier.monthly, at: ev.at, periodEnd: s.accessUntil });
    } else if (ev.type === 'cancel') {
      if (!sub || sub.status !== 'active') continue;
      sub.status = 'canceled';
      sub.canceledAt = ev.at;
    } else if (ev.type === 'unlock') {
      const active = sub && dayStart(sub.accessUntil) > at;
      const price = active ? 0 : tierInfo(ev.tier ?? sub?.tier ?? 'basic').leadPrice;
      if (price > 0) charges.push({ vendorId: ev.vendorId, kind: 'lead', amount: price, at: ev.at, leadId: ev.leadId });
    }
  }
  renewUntil(untilMs);
  return { charges, subscriptions: [...subs.values()] };

  function renewUntil(ms) {
    for (const s of subs.values()) {
      if (s.status !== 'active') continue;
      for (;;) {
        const date = renewalDate(s.anchorDay, s.startYear, s.startMonth0, s.nextIndex);
        const due = dayStart(date);
        if (due > ms) break;
        s.nextIndex += 1;
        s.accessUntil = renewalDate(s.anchorDay, s.startYear, s.startMonth0, s.nextIndex);
        charges.push({ vendorId: s.vendorId, kind: 'subscription', amount: tierInfo(s.tier).monthly, at: new Date(due).toISOString(), periodEnd: s.accessUntil });
      }
    }
  }
}

/** Status of one vendor's plan at time `now`, from the replay. */
export function planStatus(events, vendorId, now) {
  const { charges, subscriptions } = replayBilling(events.filter((e) => e.vendorId === vendorId), now);
  const sub = subscriptions[0] ?? null;
  const nowMs = Date.parse(now);
  const active = Boolean(sub && dayStart(sub.accessUntil) > nowMs);
  return {
    tier: sub?.tier ?? null,
    status: !sub ? 'none' : sub.status === 'active' ? 'active' : active ? 'canceled_until_end' : 'ended',
    accessUntil: sub?.accessUntil ?? null,
    nextCharge: sub?.status === 'active' ? sub.accessUntil : null,
    totalCharged: charges.reduce((a, c) => a + c.amount, 0),
    charges,
  };
}

