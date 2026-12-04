// Deterministic generator of synthetic weddings: guest lists with households, sides, languages
// and ages, "sit together" and "keep apart" pairs, tables, and the reception slots used by the
// planner. The same seed and options always give the same events, on any machine.
//
// Version 1 (phase 0): sizes up to a few hundred guests, simple friend circles. ROADMAP phase 1
// extends it to 10k events of 300-1000 guests with harder structures.

import { seededRandom, subSeed, pick, intBetween, weighted, sample } from '../shared/random.js';
import { REGIONS, LANGUAGES } from '../shared/config.js';
import { suggestTables } from '../shared/seating.js';
import { FIRST_NAMES, SURNAMES } from './names.js';

const HOUSEHOLD_SIZES = [[1, 15], [2, 40], [3, 15], [4, 18], [5, 8], [6, 4]];

/**
 * One wedding with about `guests` guests (it stops at the first household that reaches it).
 * Returns { id, seed, region, guests, households, together, apart, tables, slots }.
 */
export function generateEvent(seed, { guests = 150, tableSize = 10, kidsTable = true, index = 0 } = {}) {
  const rand = seededRandom(subSeed(seed, `event:${index}`));
  const id = `ev_${seed}_${index}`;
  const mainLanguage = rand() < 0.7 ? 'ro' : 'en';
  const households = [];
  const people = [];
  let h = 0;
  while (people.length < guests) {
    h += 1;
    const size = Math.min(weighted(rand, HOUSEHOLD_SIZES), guests - people.length);
    const hid = `${id}_h${h}`;
    const surname = pick(rand, SURNAMES);
    const side = weighted(rand, [['partner_a', 45], ['partner_b', 45], ['both', 10]]);
    const language = rand() < 0.88 ? mainLanguage : pick(rand, LANGUAGES.filter((l) => l !== mainLanguage));
    const members = [];
    for (let i = 0; i < size; i++) {
      // The first two members are adults or seniors; the rest are mostly children and teens.
      const ageGroup = i < 2 ? weighted(rand, [['adult', 75], ['senior', 25]]) : weighted(rand, [['child', 55], ['teen', 30], ['adult', 15]]);
      const g = { id: `${hid}_g${i + 1}`, name: `${pick(rand, FIRST_NAMES)} ${surname}`, household: hid, ageGroup, language, side };
      members.push(g.id);
      people.push(g);
    }
    households.push({ id: hid, name: `${surname} household`, side, members });
  }

  // Friend circles: groups of 2-4 households of the same side that would like to sit together.
  const together = [];
  const pool = sample(rand, households, households.length);
  for (let i = 0; i + 1 < pool.length; ) {
    const k = intBetween(rand, 2, 4);
    const circle = pool.slice(i, i + k);
    i += k;
    if (rand() < 0.4) continue; // not every household belongs to a circle
    for (let a = 0; a < circle.length; a++) {
      for (let b = a + 1; b < circle.length; b++) together.push([circle[a].members[0], circle[b].members[0]]);
    }
  }

  // Conflicts: about one pair per hundred guests, always between different households.
  const apart = [];
  const adults = people.filter((p) => p.ageGroup === 'adult' || p.ageGroup === 'senior');
  const wantedConflicts = Math.floor(people.length / 100) + (rand() < 0.5 ? 1 : 0);
  for (let tries = 0; apart.length < wantedConflicts && tries < 1000 && adults.length > 1; tries++) {
    const [a, b] = sample(rand, adults, 2);
    if (a.household !== b.household) apart.push([a.id, b.id]);
  }

  const children = people.filter((p) => p.ageGroup === 'child').length;
  const kidsSeats = kidsTable && children >= 6 ? Math.min(12, children) : 0;
  const tables = suggestTables(people.length, tableSize, kidsSeats);

  const adultsCount = people.filter((p) => p.ageGroup !== 'child').length;
  const region = pick(rand, REGIONS).value;
  const slots = [
    { id: `${id}_s1`, type: 'civil_ceremony', durationMinutes: 45, adults: Math.round(adultsCount * 0.4), children: Math.round(children * 0.3), servesAlcohol: true, fullMeal: false, order: 0 },
    { id: `${id}_s2`, type: 'reception', durationMinutes: intBetween(rand, 6, 11) * 60, adults: adultsCount, children, servesAlcohol: true, fullMeal: true, order: 1 },
  ];

  return { id, seed, region, guests: people, households, together, apart, tables, slots };
}

/** `count` events with guest counts spread between min and max (inclusive). Lazy, so it can stream. */
export function* generateEvents(seed, { count = 100, minGuests = 80, maxGuests = 300, tableSize = 10 } = {}) {
  const sizes = seededRandom(subSeed(seed, 'sizes'));
  for (let i = 0; i < count; i++) {
    yield generateEvent(seed, { guests: intBetween(sizes, minGuests, maxGuests), tableSize, index: i });
  }
}

/** The seating problem part of an event (what shared/seating.js takes). */
export function seatingProblem(event) {
  return {
    tables: event.tables,
    guests: event.guests.map(({ id, household, ageGroup, language, side }) => ({ id, household, ageGroup, language, side })),
    together: event.together,
    apart: event.apart,
  };
}
