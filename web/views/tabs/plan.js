// The generated plan: quantities per slot, venue, music, budget split and warnings.
// Phase 0 shows the reference numbers (fixed averages plus a 10% buffer).

import { h } from '../../dom.js';
import { api } from '../../api.js';
import { label } from '/shared/config.js';

const MUSIC = { dj: 'DJ', band_and_dj: 'Band and DJ', full_band: 'Full band' };

export async function render({ wedding: w, meta: m }) {
  const plan = await api.get(`/api/weddings/${w.id}/plan`);
  const kv = (rows) => h('table', { class: 'data' }, h('tbody', {}, rows.filter(Boolean).map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: 'num' }, String(v))))));

  const slotCards = plan.slots.map((s) =>
    h(
      'section',
      { class: 'panel stack' },
      h('h2', {}, `${s.title} · ${s.guests} guests`),
      s.drinks
        ? kv([
            ['Wine (0.75 L bottles)', s.drinks.wineBottles],
            ['Beer (0.33 L bottles)', s.drinks.beerBottles],
            ['Spirits (0.7 L bottles)', s.drinks.spiritsBottles],
            ['Champagne (bottles)', s.drinks.champagneBottles],
            ['Water (liters)', s.drinks.waterLiters],
            ['Juice (liters)', s.drinks.juiceLiters],
            ['Glasses: wine / champagne / water / spirits', `${s.glasses.wine} / ${s.glasses.champagne} / ${s.glasses.water} / ${s.glasses.spirits}`],
          ])
        : null,
      s.drinksCost !== undefined ? kv([['Drinks in the menu (USD)', s.drinksCost ?? 'needs a region']]) : null,
      s.toast ? kv([['Toast: champagne bottles', s.toast.champagneBottles], ['Toast: glasses', s.toast.glasses]]) : null,
      s.sweets ? kv(Object.entries(s.sweets).map(([k, v]) => [{ cakeKg: 'Cake (kg)', candyBarKg: 'Candy bar (kg)', ceremonySweetsKg: 'Sweets (kg)' }[k], v])) : null,
      s.venue ? kv([['Venue area (m²)', `${s.venue.areaM2} (${s.venue.minM2}–${s.venue.maxM2})`], ['Round tables of 10', s.venue.roundTables]]) : null,
    ),
  );

  return h(
    'div',
    { class: 'stack' },
    plan.warnings.map((x) => h('div', { class: 'warning' }, x.message)),
    h('p', { class: 'muted small' }, 'Quantities are averages plus 10%. A probability-based version (enough with 95% certainty) is planned.'),
    plan.music
      ? h('section', { class: 'panel' }, h('h2', {}, `Music: ${MUSIC[plan.music.choice]}`), h('p', {}, plan.music.reason), plan.music.musicBudget !== undefined && plan.music.musicBudget !== null ? h('p', { class: 'muted small' }, `Music budget ${plan.music.musicBudget} USD; band ${plan.music.bandCost} USD, DJ ${plan.music.djCost} USD in ${label(m.REGIONS, w.region)}.`) : null)
      : null,
    slotCards,
    plan.budget
      ? h(
          'section',
          { class: 'panel stack' },
          h('h2', {}, `Budget: ${plan.budget.total} USD`),
          h(
            'table',
            { class: 'data' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Category'), h('th', { class: 'num' }, 'Share'), h('th', { class: 'num' }, 'USD'))),
            h('tbody', {}, plan.budget.categories.map((c) => h('tr', {}, h('td', {}, c.label), h('td', { class: 'num' }, `${(c.share * 100).toFixed(1)}%`), h('td', { class: 'num' }, String(c.amount))))),
          ),
        )
      : null,
  );
}
