// Seating plan: run the solver, see the tables, the hard-rule check and the soft costs.
// Phase 0 uses the greedy reference solver.

import { h, toast } from '../../dom.js';
import { api } from '../../api.js';

const HARD = { unseated: 'Guests without a seat', overCapacity: 'Seats over capacity', splitHouseholds: 'Split households', conflicts: '"Keep apart" pairs at one table', adultAtKidsTable: 'Adults at the kids table' };
const SOFT = { apartPreference: '"Sit together" wishes missed', languageMismatch: 'Guests alone with their language', ageSpread: 'Age spread (steps)', childNotAtKidsTable: 'Children away from the kids table', lonelyGuest: 'Guests who know nobody at the table', emptySeats: 'Empty seats at used tables' };

export async function render({ wedding: w, canEdit, rerender }) {
  const seating = await api.get(`/api/weddings/${w.id}/seating`);
  const run = h('button', {
    class: 'primary',
    onclick: async () => {
      run.disabled = true;
      try {
        await api.post(`/api/weddings/${w.id}/seating`);
        toast('Seating plan updated.');
        rerender();
      } catch (err) {
        toast(err.message);
        run.disabled = false;
      }
    },
  }, seating ? 'Run again' : 'Make a seating plan');

  const head = h(
    'div',
    { class: 'row spread' },
    h('p', { class: 'muted small' }, `Tables of ${w.seatingRules.tableSize}${w.seatingRules.kidsTable ? ', with a kids table when there are 6 or more children' : ''}.`),
    canEdit ? run : null,
  );
  if (!seating) return h('div', { class: 'stack' }, head, h('p', { class: 'muted' }, 'No seating plan yet.'));

  const s = seating.score;
  return h(
    'div',
    { class: 'stack' },
    head,
    seating.stale ? h('div', { class: 'warning' }, 'The guest list changed since this plan was made. Run it again.') : null,
    h(
      'div',
      { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, s.feasible ? 'valid' : 'not valid'), 'hard rules'),
      h('div', { class: 'stat' }, h('b', {}, String(s.cost)), 'soft cost (lower is better)'),
      h('div', { class: 'stat' }, h('b', {}, `${seating.ms} ms`), `solver: ${seating.solver}`),
    ),
    h(
      'details',
      { class: 'panel' },
      h('summary', {}, 'Score details'),
      h(
        'table',
        { class: 'data' },
        h(
          'tbody',
          {},
          Object.entries(s.hard).map(([k, v]) => h('tr', {}, h('th', {}, HARD[k] ?? k), h('td', { class: 'num' }, h('span', { class: `badge ${v ? 'bad' : 'good'}` }, String(v))))),
          Object.entries(s.soft).map(([k, v]) => h('tr', {}, h('th', {}, SOFT[k] ?? k), h('td', { class: 'num' }, String(v)))),
        ),
      ),
    ),
    seating.unseated.length ? h('div', { class: 'warning' }, `Without a seat: ${seating.unseated.map((g) => g.name).join(', ')}`) : null,
    h(
      'div',
      { class: 'tables' },
      seating.tables
        .filter((t) => t.guests.length)
        .map((t) =>
          h(
            'div',
            { class: `table-card${t.kids ? ' kids' : ''}` },
            h('div', { class: 'row spread' }, h('b', {}, t.kids ? 'Kids table' : `Table ${t.id.slice(1)}`), h('span', { class: 'muted' }, `${t.guests.length}/${t.capacity}`)),
            h('ul', {}, t.guests.map((g) => h('li', {}, `${g.name} `, h('span', { class: 'muted' }, `${g.ageGroup}, ${g.language}`)))),
          ),
        ),
    ),
  );
}
