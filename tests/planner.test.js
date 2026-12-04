import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePlan, budgetSplit, musicChoice } from '../shared/quantities.js';
import { validateWedding, validateSlot, validateHousehold, validateMember } from '../shared/validate.js';
import { seededRandom } from '../shared/random.js';

const reception = { id: 's1', type: 'reception', title: 'Reception', durationMinutes: 480, adults: 100, children: 10, servesAlcohol: true, fullMeal: true, order: 1 };

test('reference quantities for a 100-adult, 8-hour reception', () => {
  const plan = computePlan({ region: 'riverside', totalBudget: 30000, drinkMode: 'quantities' }, [reception]);
  const s = plan.slots[0];
  // 100 adults x 0.75 drinks/h x 8 h = 600 standard drinks.
  assert.equal(s.drinks.standardDrinks, 600);
  // wine: 600 x 40% x 150 ml = 36 L = 48 bottles, +10% = 52.8 -> 53
  assert.equal(s.drinks.wineBottles, 53);
  // beer: 600 x 20% = 120 bottles, +10% -> 132
  assert.equal(s.drinks.beerBottles, 132);
  // spirits: 600 x 15% x 50 ml = 4.5 L = 6.43 bottles, +10% -> 8
  assert.equal(s.drinks.spiritsBottles, 8);
  assert.equal(s.sweets.cakeKg, 14); // 110 x 120 g = 13.2 kg -> 14
  assert.equal(s.venue.areaM2, 198);
  assert.equal(s.venue.roundTables, 11);
});

test('cost mode gives a drinks cost instead of quantities', () => {
  const plan = computePlan({ region: 'riverside', totalBudget: 30000, drinkMode: 'cost' }, [reception]);
  assert.equal(plan.slots[0].drinks, undefined);
  assert.equal(plan.slots[0].drinksCost, 1900); // 100 x 19
});

test('warnings: no reception, no budget, low catering budget', () => {
  const ceremony = { ...reception, id: 'c', type: 'civil_ceremony' };
  const codes = (p) => p.warnings.map((w) => w.code);
  assert.deepEqual(codes(computePlan({ region: 'riverside' }, [ceremony])), ['no_reception', 'no_budget']);
  assert.ok(codes(computePlan({ region: 'old_harbour', totalBudget: 5000 }, [reception])).includes('catering_low'));
});

test('budget split adds up to the total and favors priorities', () => {
  for (const total of [1, 999, 31_337, 100_000]) {
    const b = budgetSplit(total, ['music', 'photo_video']);
    assert.equal(b.categories.reduce((a, c) => a + c.amount, 0), total);
  }
  const plain = budgetSplit(10_000, []);
  const ranked = budgetSplit(10_000, ['music']);
  const music = (b) => b.categories.find((c) => c.category === 'music').amount;
  assert.ok(music(ranked) > music(plain));
  assert.equal(plain.categories.some((c) => c.category === 'drinks'), false);
  assert.equal(budgetSplit(10_000, [], 'cost').categories.some((c) => c.category === 'drinks'), true);
});

test('music: DJ for small parties, band when the budget allows', () => {
  const region = { bandCost: 3000, djCost: 800 };
  assert.equal(musicChoice(60, 100_000, undefined, region).choice, 'dj');
  assert.equal(musicChoice(150, 50_000, undefined, region).choice, 'band_and_dj');
  assert.equal(musicChoice(250, 50_000, undefined, region).choice, 'full_band');
  assert.equal(musicChoice(250, 10_000, undefined, region).choice, 'dj');
});

test('validation cleans input and reports bad fields', () => {
  const ok = validateWedding({ name: '  Ana   & Radu ', region: 'highmoor', dateStatus: 'set', weddingDate: '2027-05-01', totalBudget: '25000', extra: 'dropped' });
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.value.name, 'Ana & Radu');
  assert.equal(ok.value.totalBudget, 25000);
  assert.equal('extra' in ok.value, false);
  const bad = validateWedding({ name: 'A', region: 'atlantis', dateStatus: 'set', weddingDate: '2027-02-30', budgetPriorities: ['music', 'music'] });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['budgetPriorities', 'name', 'region', 'weddingDate']);
  assert.equal(validateWedding(null).value, null);
  assert.equal(validateWedding([]).value, null);

  assert.deepEqual(validateSlot({ type: 'reception', adults: '80', start: '2027-06-19T19:00' }).errors, {});
  assert.ok(validateSlot({ type: 'reception', adults: -1 }).errors.adults);
  assert.ok(validateSlot({ type: 'reception', adults: 1.5 }).errors.adults);
  assert.ok(validateSlot({ type: 'reception', adults: 5, start: 'tomorrow' }).errors.start);

  assert.deepEqual(validateHousehold({ name: 'The Ulmeni family', guests: [{ name: 'Ion Ulmeni' }] }).errors, {});
  assert.ok(validateHousehold({ name: 'X family', guests: [] }).errors.guests);
  assert.ok(validateHousehold({ name: 'Y family', guests: [{ name: '' }] }).errors['guests.0.name']);

  assert.ok(validateMember({ email: 'not-an-email', role: 'parent', permission: 'viewer' }).errors.email);
  assert.ok(validateMember({ email: 'a@b.example', role: 'parent', permission: 'owner' }).errors.permission);
});

test('seeded random is the same for the same seed', () => {
  const a = seededRandom(42);
  const b = seededRandom(42);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
  assert.notEqual(seededRandom(1)(), seededRandom(2)());
});
