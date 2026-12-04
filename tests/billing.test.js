import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renewalDate, replayBilling, planStatus } from '../shared/billing.js';
import { generateBillingHistories } from '../gen/billing.js';

const V = 'ven_1';
const sub = (at, tier = 'standard') => ({ at, type: 'subscribe', vendorId: V, tier });
const cancel = (at) => ({ at, type: 'cancel', vendorId: V });
const unlock = (at, tier = 'standard') => ({ at, type: 'unlock', vendorId: V, tier, leadId: `l_${at}` });

test('renewals keep the anchor day and use the last day of shorter months', () => {
  const dates = [1, 2, 3, 4].map((k) => renewalDate(31, 2027, 0, k));
  assert.deepEqual(dates, ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.equal(renewalDate(30, 2027, 11, 2), '2028-02-29'); // leap year
  assert.equal(renewalDate(10, 2027, 0, 12), '2028-01-10');
});

test('a plan started on Jan 10 is charged on the 10th of each month', () => {
  const { charges } = replayBilling([sub('2027-01-10T14:00:00Z')], '2027-04-15T00:00:00Z');
  assert.deepEqual(charges.map((c) => c.at.slice(0, 10)), ['2027-01-10', '2027-02-10', '2027-03-10', '2027-04-10']);
  assert.ok(charges.every((c) => c.amount === 40));
});

test('cancel before midnight of the renewal day stops the charge; at or after it is too late', () => {
  const early = replayBilling([sub('2027-01-10T14:00:00Z'), cancel('2027-02-09T23:59:59Z')], '2027-06-01T00:00:00Z');
  assert.equal(early.charges.length, 1);
  assert.equal(early.subscriptions[0].accessUntil, '2027-02-10');
  const late = replayBilling([sub('2027-01-10T14:00:00Z'), cancel('2027-02-10T00:00:00Z')], '2027-06-01T00:00:00Z');
  assert.equal(late.charges.length, 2);
  assert.equal(late.subscriptions[0].accessUntil, '2027-03-10');
});

test('subscribing again after a cancel starts a new anchor day', () => {
  const r = replayBilling([sub('2027-01-10T08:00:00Z'), cancel('2027-03-09T10:00:00Z'), sub('2027-03-20T10:00:00Z')], '2027-05-25T00:00:00Z');
  assert.deepEqual(r.charges.map((c) => c.at.slice(0, 10)), ['2027-01-10', '2027-02-10', '2027-03-20', '2027-04-20', '2027-05-20']);
});

test('lead unlocks are free while the plan gives access, paid otherwise', () => {
  const r = replayBilling(
    [unlock('2027-01-05T10:00:00Z'), sub('2027-01-10T10:00:00Z'), unlock('2027-01-20T10:00:00Z'), cancel('2027-02-01T10:00:00Z'), unlock('2027-02-09T10:00:00Z'), unlock('2027-02-11T10:00:00Z')],
    '2027-03-01T00:00:00Z',
  );
  const leads = r.charges.filter((c) => c.kind === 'lead');
  assert.deepEqual(leads.map((c) => c.at.slice(0, 10)), ['2027-01-05', '2027-02-11']);
  assert.ok(leads.every((c) => c.amount === 4));
});

test('planStatus reports the state at a given time', () => {
  const events = [sub('2027-01-10T10:00:00Z'), cancel('2027-01-20T10:00:00Z')];
  assert.equal(planStatus(events, V, '2027-01-15T00:00:00Z').status, 'active');
  assert.equal(planStatus(events, V, '2027-02-01T00:00:00Z').status, 'canceled_until_end');
  assert.equal(planStatus(events, V, '2027-02-10T00:00:00Z').status, 'ended');
  assert.equal(planStatus([], V, '2027-02-10T00:00:00Z').status, 'none');
});

test('the billing generator is deterministic and keeps each history in time order', () => {
  const a = [...generateBillingHistories(4, { vendors: 200, years: 2 })];
  const b = [...generateBillingHistories(4, { vendors: 200, years: 2 })];
  assert.deepEqual(a, b);
  let events = 0;
  for (const h of a) {
    events += h.events.length;
    for (let i = 1; i < h.events.length; i++) assert.ok(h.events[i - 1].at <= h.events[i].at, `${h.vendorId} out of order`);
  }
  assert.ok(events > 1000);
  assert.ok(a.some((h) => h.events.some((e) => e.type === 'cancel')));
});
