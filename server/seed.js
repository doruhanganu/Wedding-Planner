// Demo data for the local app, built from the seeded generator so it is the same on every machine.
// All people, emails and businesses are invented (.example addresses).

import { generateEvent } from '../gen/events.js';

const id = (prefix, n) => `${prefix}_${n.toString(16).padStart(12, '0')}`;

export function generateDemo(seed = 7) {
  const at = '2026-11-01T10:00:00.000Z';
  const users = [
    { id: id('usr', 1), role: 'couple', name: 'Mara Ellery', email: 'mara@wedding.example' },
    { id: id('usr', 2), role: 'couple', name: 'Tudor Holtz', email: 'tudor@wedding.example' },
    { id: id('usr', 3), role: 'couple', name: 'Elena Ellery (mother)', email: 'elena@family.example' },
    { id: id('usr', 4), role: 'couple', name: 'Victor Brandt (witness)', email: 'victor@friends.example' },
    { id: id('usr', 5), role: 'couple', name: 'Nora Lindqvar', email: 'nora@wedding.example' },
    { id: id('usr', 6), role: 'vendor', name: 'Lindenhall Strings', email: 'office@lindenhall.example', tier: 'standard' },
    { id: id('usr', 7), role: 'vendor', name: 'Petal & Moss Atelier', email: 'hello@petalmoss.example', tier: 'basic' },
    { id: id('usr', 8), role: 'vendor', name: 'Old Harbour Hall', email: 'events@oldharbour.example', tier: 'premium' },
  ];

  const weddingId = id('wed', 1);
  const event = generateEvent(seed, { guests: 160, tableSize: 10, index: 0 });
  const guestIds = new Map();
  const households = [];
  const guests = [];
  event.households.forEach((h, hi) => {
    const hid = id('hh', hi + 1);
    households.push({ id: hid, weddingId, name: h.name, side: h.side, createdAt: at });
    for (const gid of h.members) {
      const g = event.guests.find((x) => x.id === gid);
      const newId = id('gst', guests.length + 1);
      guestIds.set(gid, newId);
      guests.push({ id: newId, weddingId, household: hid, side: g.side, name: g.name, ageGroup: g.ageGroup, language: g.language });
    }
  });
  const mapPairs = (pairs) => pairs.map(([a, b]) => [guestIds.get(a), guestIds.get(b)]);

  const weddings = [
    {
      id: weddingId,
      name: 'Mara & Tudor',
      region: 'riverside',
      style: 'garden',
      dateStatus: 'set',
      weddingDate: '2027-06-19',
      estimatedSeason: null,
      estimatedYear: null,
      totalBudget: 32000,
      drinkMode: 'quantities',
      budgetPriorities: ['photo_video', 'music'],
      seatingRules: { together: mapPairs(event.together), apart: mapPairs(event.apart), tableSize: 10, kidsTable: true },
      createdAt: at,
      updatedAt: at,
    },
    {
      id: id('wed', 2),
      name: 'Nora & Felix',
      region: 'highmoor',
      style: 'rustic',
      dateStatus: 'estimated',
      weddingDate: null,
      estimatedSeason: 'fall',
      estimatedYear: 2027,
      totalBudget: null,
      drinkMode: 'cost',
      budgetPriorities: [],
      seatingRules: { together: [], apart: [], tableSize: 8, kidsTable: false },
      createdAt: at,
      updatedAt: at,
    },
  ];

  const adults = event.guests.filter((g) => g.ageGroup !== 'child').length;
  const children = event.guests.length - adults;
  const slots = [
    { id: id('slot', 1), weddingId, type: 'civil_ceremony', title: 'Civil ceremony', start: '2027-06-19T12:00', durationMinutes: 45, locationName: 'Riverside Town Hall', adults: 52, children: 6, servesAlcohol: true, fullMeal: false, order: 0, createdAt: at },
    { id: id('slot', 2), weddingId, type: 'religious_ceremony', title: 'Religious ceremony', start: '2027-06-19T15:00', durationMinutes: 75, locationName: 'Chapel on the Hill', adults: adults - 20, children, servesAlcohol: false, fullMeal: false, order: 1, createdAt: at },
    { id: id('slot', 3), weddingId, type: 'reception', title: 'Reception', start: '2027-06-19T19:00', durationMinutes: 600, locationName: 'Willow Garden Hall', adults, children, servesAlcohol: true, fullMeal: true, order: 2, createdAt: at },
  ];

  const members = [
    { id: id('mem', 1), weddingId, email: 'mara@wedding.example', role: 'partner', permission: 'owner', status: 'active', invitedAt: at },
    { id: id('mem', 2), weddingId, email: 'tudor@wedding.example', role: 'partner', permission: 'editor', status: 'active', invitedAt: at },
    { id: id('mem', 3), weddingId, email: 'elena@family.example', role: 'parent', permission: 'editor', status: 'active', invitedAt: at },
    { id: id('mem', 4), weddingId, email: 'victor@friends.example', role: 'witness', permission: 'viewer', status: 'pending', invitedAt: at },
    { id: id('mem', 5), weddingId: id('wed', 2), email: 'nora@wedding.example', role: 'partner', permission: 'owner', status: 'active', invitedAt: at },
  ];

  const billingEvents = [
    { id: id('bev', 1), vendorId: id('usr', 6), at: '2026-08-31T21:30:00.000Z', type: 'subscribe', tier: 'standard' },
    { id: id('bev', 2), vendorId: id('usr', 7), at: '2026-10-03T09:12:00.000Z', type: 'unlock', tier: 'basic', leadId: id('lead', 1) },
    { id: id('bev', 3), vendorId: id('usr', 7), at: '2026-10-20T17:40:00.000Z', type: 'unlock', tier: 'basic', leadId: id('lead', 2) },
  ];

  return { users, weddings, members, slots, households, guests, billingEvents };
}

export function seedStore(store, demo) {
  store.transaction((tx) => {
    for (const [coll, docs] of Object.entries(demo)) for (const doc of docs) tx.put(coll, doc);
  });
}
