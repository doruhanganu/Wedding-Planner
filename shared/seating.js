// Seating plan: the problem, the score, and a greedy reference solver.
//
// Problem:
//   tables:   [{ id, capacity, kids }]           kids: true = kids table (children and teens only)
//   guests:   [{ id, household, ageGroup, language, side }]
//   together: [[guestId, guestId], ...]          soft: would like to sit at the same table
//   apart:    [[guestId, guestId], ...]          hard: must not sit at the same table
//
// Hard rules (a plan that breaks one is not valid):
//   - every guest has a seat, and no table is over capacity
//   - a household sits at one table; only its children may sit at the kids table instead
//   - no "apart" pair shares a table
//   - only children and teens sit at a kids table
// Soft costs are weighted by SEATING_WEIGHTS; lower is better.
//
// scoreSeating is the contract: the optimizer in ROADMAP phase 2 must use exactly this score
// (or an incremental version that gives the same numbers, checked by tests).

import { SEATING_WEIGHTS, AGE_GROUPS } from './config.js';

const YOUNG = new Set(['child', 'teen']);

export function validateProblem(problem) {
  const errors = [];
  const tableIds = new Set();
  for (const t of problem.tables ?? []) {
    if (typeof t.id !== 'string' || tableIds.has(t.id)) errors.push(`table id missing or repeated: ${t.id}`);
    tableIds.add(t.id);
    if (!Number.isInteger(t.capacity) || t.capacity < 1 || t.capacity > 30) errors.push(`table ${t.id}: capacity must be 1-30`);
  }
  const guestIds = new Set();
  for (const g of problem.guests ?? []) {
    if (typeof g.id !== 'string' || guestIds.has(g.id)) errors.push(`guest id missing or repeated: ${g.id}`);
    guestIds.add(g.id);
    if (!AGE_GROUPS.includes(g.ageGroup)) errors.push(`guest ${g.id}: unknown age group`);
  }
  for (const key of ['together', 'apart']) {
    for (const pair of problem[key] ?? []) {
      if (!Array.isArray(pair) || pair.length !== 2 || !guestIds.has(pair[0]) || !guestIds.has(pair[1]) || pair[0] === pair[1]) {
        errors.push(`${key}: bad pair ${JSON.stringify(pair)}`);
      }
    }
  }
  return errors;
}

/**
 * @param {object} problem
 * @param {Record<string, string|null>} assignment guestId -> tableId (or null = no seat)
 */
export function scoreSeating(problem, assignment, weights = SEATING_WEIGHTS) {
  const tableById = new Map(problem.tables.map((t) => [t.id, t]));
  const atTable = new Map(problem.tables.map((t) => [t.id, []]));
  const hard = { unseated: 0, overCapacity: 0, splitHouseholds: 0, conflicts: 0, adultAtKidsTable: 0 };
  const soft = { apartPreference: 0, languageMismatch: 0, ageSpread: 0, childNotAtKidsTable: 0, lonelyGuest: 0, emptySeats: 0 };
  const tableOf = (id) => assignment[id] ?? null;
  const hasKidsTable = problem.tables.some((t) => t.kids);

  for (const g of problem.guests) {
    const t = tableOf(g.id);
    if (t === null || !tableById.has(t)) hard.unseated += 1;
    else atTable.get(t).push(g);
  }
  for (const [id, list] of atTable) {
    const table = tableById.get(id);
    if (list.length > table.capacity) hard.overCapacity += list.length - table.capacity;
    if (table.kids) hard.adultAtKidsTable += list.filter((g) => !YOUNG.has(g.ageGroup)).length;
  }

  // Households: the non-kids-table members must share one table.
  const householdTables = new Map();
  for (const g of problem.guests) {
    const t = tableOf(g.id);
    if (t === null || tableById.get(t)?.kids) continue;
    if (!householdTables.has(g.household)) householdTables.set(g.household, new Set());
    householdTables.get(g.household).add(t);
  }
  for (const set of householdTables.values()) if (set.size > 1) hard.splitHouseholds += set.size - 1;

  for (const [a, b] of problem.apart ?? []) {
    if (tableOf(a) !== null && tableOf(a) === tableOf(b)) hard.conflicts += 1;
  }
  const partners = new Map();
  for (const [a, b] of problem.together ?? []) {
    if (tableOf(a) === null || tableOf(a) !== tableOf(b)) soft.apartPreference += 1;
    if (!partners.has(a)) partners.set(a, new Set());
    if (!partners.has(b)) partners.set(b, new Set());
    partners.get(a).add(b);
    partners.get(b).add(a);
  }

  for (const [id, list] of atTable) {
    if (list.length === 0) continue;
    const table = tableById.get(id);
    soft.emptySeats += Math.max(0, table.capacity - list.length);
    if (table.kids) continue;
    const langs = new Map();
    for (const g of list) langs.set(g.language, (langs.get(g.language) ?? 0) + 1);
    for (const g of list) if (langs.get(g.language) === 1 && list.length > 1) soft.languageMismatch += 1;
    const adultAges = list.filter((g) => !YOUNG.has(g.ageGroup)).map((g) => AGE_GROUPS.indexOf(g.ageGroup));
    if (adultAges.length) soft.ageSpread += Math.max(...adultAges) - Math.min(...adultAges);
    for (const g of list) {
      if (g.ageGroup === 'child' && hasKidsTable) soft.childNotAtKidsTable += 1;
      if (list.length === 1) continue;
      const knows = list.some(
        (o) => o !== g && (o.household === g.household || o.side === g.side || o.side === 'both' || g.side === 'both' || partners.get(g.id)?.has(o.id)),
      );
      if (!knows) soft.lonelyGuest += 1;
    }
  }

  const hardTotal = Object.values(hard).reduce((a, b) => a + b, 0);
  let cost = 0;
  for (const [k, v] of Object.entries(soft)) cost += v * (weights[k] ?? 0);
  return { feasible: hardTotal === 0, hard, soft, cost: Math.round(cost * 100) / 100 };
}

/**
 * Greedy reference: households biggest first, each to the first table with room and no conflict,
 * preferring a table where someone they want to sit with is already seated. Children go to the
 * kids table while it has room. Fast and simple; usually valid, rarely good.
 */
export function greedySeating(problem) {
  const assignment = {};
  const used = new Map(problem.tables.map((t) => [t.id, 0]));
  const seated = new Map(problem.tables.map((t) => [t.id, new Set()]));
  const conflicts = new Map();
  for (const [a, b] of problem.apart ?? []) {
    if (!conflicts.has(a)) conflicts.set(a, new Set());
    if (!conflicts.has(b)) conflicts.set(b, new Set());
    conflicts.get(a).add(b);
    conflicts.get(b).add(a);
  }
  const friends = new Map();
  for (const [a, b] of problem.together ?? []) {
    if (!friends.has(a)) friends.set(a, []);
    if (!friends.has(b)) friends.set(b, []);
    friends.get(a).push(b);
    friends.get(b).push(a);
  }
  const kidsTables = problem.tables.filter((t) => t.kids);
  const tables = problem.tables.filter((t) => !t.kids);

  const units = new Map();
  for (const g of problem.guests) {
    if (g.ageGroup === 'child' && kidsTables.length) {
      const kt = kidsTables.find((t) => used.get(t.id) < t.capacity && ![...seated.get(t.id)].some((o) => conflicts.get(g.id)?.has(o)));
      if (kt) {
        place(g.id, kt.id);
        continue;
      }
    }
    if (!units.has(g.household)) units.set(g.household, []);
    units.get(g.household).push(g.id);
  }

  const order = [...units.values()].sort((a, b) => b.length - a.length);
  for (const members of order) {
    const fits = (t) =>
      t.capacity - used.get(t.id) >= members.length && !members.some((m) => [...seated.get(t.id)].some((o) => conflicts.get(m)?.has(o)));
    const wanted = new Set(members.flatMap((m) => (friends.get(m) ?? []).map((f) => assignment[f]).filter(Boolean)));
    const table = tables.find((t) => wanted.has(t.id) && fits(t)) ?? tables.find(fits);
    for (const m of members) {
      if (table) place(m, table.id);
      else assignment[m] = null;
    }
  }
  return assignment;

  function place(guestId, tableId) {
    assignment[guestId] = tableId;
    used.set(tableId, used.get(tableId) + 1);
    seated.get(tableId).add(guestId);
  }
}

/** Tables needed for `guests` people with tables of `size` seats, plus one spare. */
export function suggestTables(guests, size = 10, kidsSeats = 0) {
  const tables = [];
  const regular = Math.ceil(Math.max(0, guests - kidsSeats) / size) + 1;
  for (let i = 1; i <= regular; i++) tables.push({ id: `t${i}`, capacity: size, kids: false });
  if (kidsSeats > 0) tables.push({ id: 'kids', capacity: kidsSeats, kids: true });
  return tables;
}
