import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreSeating, greedySeating, validateProblem, suggestTables } from '../shared/seating.js';
import { generateEvent, generateEvents, seatingProblem } from '../gen/events.js';

const g = (id, household, ageGroup = 'adult', language = 'en', side = 'partner_a') => ({ id, household, ageGroup, language, side });

function small() {
  return {
    tables: [{ id: 't1', capacity: 4, kids: false }, { id: 't2', capacity: 4, kids: false }, { id: 'kids', capacity: 2, kids: true }],
    guests: [g('a1', 'A'), g('a2', 'A'), g('a3', 'A', 'child'), g('b1', 'B'), g('b2', 'B', 'adult', 'de', 'partner_b'), g('c1', 'C', 'senior')],
    together: [['a1', 'c1']],
    apart: [['a1', 'b1']],
  };
}

test('a valid plan has no hard violations', () => {
  const p = small();
  const s = scoreSeating(p, { a1: 't1', a2: 't1', a3: 'kids', c1: 't1', b1: 't2', b2: 't2' });
  assert.equal(s.feasible, true);
  assert.equal(s.soft.apartPreference, 0);
  assert.equal(s.soft.childNotAtKidsTable, 0);
});

test('each hard rule is detected', () => {
  const p = small();
  const base = { a1: 't1', a2: 't1', a3: 'kids', c1: 't1', b1: 't2', b2: 't2' };
  assert.equal(scoreSeating(p, { ...base, c1: null }).hard.unseated, 1);
  assert.equal(scoreSeating(p, { ...base, b1: 't1', b2: 't1' }).hard.overCapacity, 1); // 5 people at a table of 4
  assert.equal(scoreSeating(p, { ...base, a2: 't2' }).hard.splitHouseholds, 1);
  assert.equal(scoreSeating(p, { ...base, b1: 't1', c1: 't2' }).hard.conflicts, 1);
  assert.equal(scoreSeating(p, { ...base, c1: 'kids' }).hard.adultAtKidsTable, 1);
  // A child may leave its household for the kids table, but an adult may not.
  assert.equal(scoreSeating(p, { ...base, a3: 't1' }).hard.splitHouseholds, 0);
});

test('the greedy reference gives valid plans on generated weddings', () => {
  let valid = 0;
  let n = 0;
  for (const ev of generateEvents(3, { count: 30, minGuests: 50, maxGuests: 400 })) {
    const p = seatingProblem(ev);
    assert.deepEqual(validateProblem(p), []);
    const s = scoreSeating(p, greedySeating(p));
    n += 1;
    if (s.feasible) valid += 1;
  }
  assert.ok(valid >= 27, `only ${valid}/${n} valid`);
});

test('validateProblem catches bad input', () => {
  const p = small();
  p.tables.push({ id: 't1', capacity: 0 });
  p.apart.push(['a1', 'zz']);
  assert.equal(validateProblem(p).length, 3);
});

test('suggestTables leaves room for everyone', () => {
  const t = suggestTables(95, 10, 8);
  assert.ok(t.reduce((a, x) => a + x.capacity, 0) >= 95);
  assert.equal(t.filter((x) => x.kids).length, 1);
});

test('the event generator is deterministic', () => {
  assert.deepEqual(generateEvent(5, { guests: 200, index: 3 }), generateEvent(5, { guests: 200, index: 3 }));
  assert.notDeepEqual(generateEvent(5, { guests: 200 }).guests, generateEvent(6, { guests: 200 }).guests);
  const ev = generateEvent(9, { guests: 333 });
  assert.equal(ev.guests.length, 333);
  for (const [a, b] of ev.apart) assert.notEqual(ev.guests.find((x) => x.id === a).household, ev.guests.find((x) => x.id === b).household);
});
