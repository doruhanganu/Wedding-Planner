// Planner, reference version: quantities, venue size, music and budget from fixed averages.
//
// Every guest is treated as the average guest, so the result is the *expected* amount, plus a
// flat safety buffer. That is the weak point the Monte Carlo model (ROADMAP phase 3) replaces:
// "expected" means running out at about half of all weddings. This file stays as the reference
// the Monte Carlo model is checked against (its mean must match these numbers before the buffer).
//
// Pure functions, no I/O: used by the server and the browser.

import { PLANNER_DEFAULTS, REGIONS, BUDGET_CATEGORIES } from './config.js';

const ceil = Math.ceil;
const round1 = (x) => Math.round(x * 10) / 10;

export function regionConfig(region) {
  return REGIONS.find((r) => r.value === region) ?? null;
}

/**
 * @param {object} wedding  { region, totalBudget, drinkMode, budgetPriorities: [category...] }
 * @param {object[]} slots  [{ id, type, title, durationMinutes, adults, children, servesAlcohol, fullMeal }]
 * @param {object} [overrides] values that replace PLANNER_DEFAULTS
 */
export function computePlan(wedding, slots, overrides = {}) {
  const c = { ...PLANNER_DEFAULTS, ...overrides };
  const region = regionConfig(wedding.region);
  const warnings = [];
  const ordered = [...slots].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const slotPlans = ordered.map((slot) => slotPlan(slot, wedding, c, region));
  const reception = ordered.find((s) => s.type === 'reception') ?? null;
  const receptionGuests = reception ? reception.adults + reception.children : 0;

  const music = reception ? musicChoice(receptionGuests, wedding.totalBudget, c, region) : null;
  const budget = wedding.totalBudget ? budgetSplit(wedding.totalBudget, wedding.budgetPriorities ?? [], wedding.drinkMode) : null;

  if (!reception) warnings.push({ code: 'no_reception', message: 'Add a reception to get venue size, music and drink quantities.' });
  if (!wedding.totalBudget) warnings.push({ code: 'no_budget', message: 'Without a total budget only quantities are calculated, not costs.' });
  if (budget && region && receptionGuests > 0) {
    const perGuest = budget.categories.find((x) => x.category === 'venue_catering').amount / receptionGuests;
    if (perGuest < region.minCateringPerGuest) {
      warnings.push({
        code: 'catering_low',
        message: `Venue and catering budget is ${Math.round(perGuest)} USD per guest; in ${region.label} it rarely goes below ${region.minCateringPerGuest} USD.`,
      });
    }
  }
  const maxSlot = Math.max(0, ...ordered.map((s) => s.adults + s.children));
  if (wedding.guestCount && maxSlot > wedding.guestCount) {
    warnings.push({ code: 'guest_mismatch', message: `A slot has ${maxSlot} guests but the guest list has ${wedding.guestCount}.` });
  }

  return { slots: slotPlans, music, budget, warnings };
}

function slotPlan(slot, wedding, c, region) {
  const adults = slot.adults;
  const children = slot.children;
  const guests = adults + children;
  const hours = (slot.durationMinutes ?? 0) / 60;
  const buffer = 1 + c.safetyBuffer;
  const out = { id: slot.id, type: slot.type, title: slot.title, guests };
  const party = slot.type === 'reception' || slot.type === 'after_party'; // ceremonies only get a toast

  if (party && slot.servesAlcohol && wedding.drinkMode === 'cost') {
    out.drinksCost = region ? Math.round(adults * region.drinksPerGuest) : null;
  } else if (party && slot.servesAlcohol && hours > 0) {
    const standard = adults * c.drinksPerAdultHour * hours;
    const wineLiters = (standard * c.drinkShares.wine * c.wineGlassMl) / 1000;
    const beerBottles = standard * c.drinkShares.beer;
    const spiritsLiters = (standard * c.drinkShares.spirits * c.spiritsShotMl) / 1000;
    out.drinks = {
      standardDrinks: round1(standard),
      wineBottles: ceil(((wineLiters * 1000) / c.wineBottleMl) * buffer),
      beerBottles: ceil(beerBottles * buffer),
      spiritsBottles: ceil(((spiritsLiters * 1000) / c.spiritsBottleMl) * buffer),
      waterLiters: ceil(guests * c.waterLitersPerGuestHour * hours * buffer),
      juiceLiters: ceil(guests * c.juiceLitersPerGuestHour * hours * buffer),
      champagneBottles: ceil((adults / c.guestsPerChampagneBottle) * buffer),
    };
    out.glasses = {
      wine: ceil(adults * 1.5 * buffer),
      champagne: ceil(adults * buffer),
      water: ceil(guests * 1.5 * buffer),
      spirits: ceil(adults * 0.8 * buffer),
    };
  }

  if (slot.type === 'reception') {
    out.sweets = { cakeKg: ceil((guests * c.cakeGramsPerGuest) / 1000), candyBarKg: round1(guests * c.candyBarKgPerGuest) };
    out.venue = {
      areaM2: ceil(guests * c.m2PerGuest),
      minM2: ceil(guests * c.m2PerGuestMin),
      maxM2: ceil(guests * c.m2PerGuestMax),
      roundTables: ceil(guests / c.guestsPerRoundTable),
    };
  } else if (slot.type === 'civil_ceremony' || slot.type === 'religious_ceremony') {
    out.sweets = { ceremonySweetsKg: round1(guests * c.ceremonySweetsKgPerGuest) };
    if (slot.servesAlcohol) out.toast = { champagneBottles: ceil(adults / c.guestsPerChampagneBottle), glasses: adults };
  }
  return out;
}

export function musicChoice(guests, totalBudget, c = PLANNER_DEFAULTS, region = null) {
  const musicBudget = totalBudget ? totalBudget * c.musicShare : null;
  const band = region?.bandCost ?? null;
  const dj = region?.djCost ?? null;
  let choice;
  let reason;
  if (musicBudget === null || band === null) {
    choice = guests < c.bandMinGuests ? 'dj' : 'band_and_dj';
    reason = 'No budget or region yet: chosen by guest count only.';
  } else if (guests < c.bandMinGuests || musicBudget < dj) {
    choice = 'dj';
    reason = guests < c.bandMinGuests ? `Fewer than ${c.bandMinGuests} guests.` : 'The music budget is below the usual DJ price.';
  } else if (guests <= c.fullBandMinGuests && musicBudget >= band) {
    choice = 'band_and_dj';
    reason = 'Mid-size party and the budget covers a band.';
  } else if (guests > c.fullBandMinGuests && musicBudget >= band) {
    choice = 'full_band';
    reason = 'Large party and the budget covers a full band.';
  } else {
    choice = 'dj';
    reason = 'The music budget does not cover a band.';
  }
  return { choice, reason, musicBudget: musicBudget === null ? null : Math.round(musicBudget), bandCost: band, djCost: dj };
}

/**
 * Splits the budget by category. Categories ranked by the couple get more, unranked ones keep the
 * default share, and the result is scaled back to 100%. The drinks category only exists in cost mode.
 */
export function budgetSplit(total, priorities = [], drinkMode = 'quantities', step = PLANNER_DEFAULTS.priorityStep) {
  const cats = BUDGET_CATEGORIES.filter((x) => drinkMode === 'cost' || x.value !== 'drinks');
  const n = priorities.length;
  const weights = cats.map((cat) => {
    const rank = priorities.indexOf(cat.value);
    const factor = rank === -1 ? 1 : 1 + step * ((n - rank) / Math.max(1, n)) * 2 - step;
    return cat.share * factor;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const categories = cats.map((cat, i) => ({ category: cat.value, label: cat.label, share: weights[i] / sum, amount: 0 }));
  // Whole dollars that add up exactly to the total (largest remainder).
  let assigned = 0;
  for (const x of categories) {
    x.amount = Math.floor(total * x.share);
    assigned += x.amount;
  }
  const byRemainder = [...categories].sort((a, b) => total * b.share - b.amount - (total * a.share - a.amount));
  for (let i = 0; i < total - assigned; i++) byRemainder[i % byRemainder.length].amount += 1;
  for (const x of categories) x.share = Math.round(x.share * 10000) / 10000;
  return { total, categories };
}
