// Schedule of the day: one slot per ceremony or party, each with its own guests and duration.

import { h, options, showErrors, toast } from '../../dom.js';
import { api } from '../../api.js';
import { label } from '/shared/config.js';

export async function render({ wedding: w, meta: m, canEdit, rerender }) {
  const slots = await api.get(`/api/weddings/${w.id}/slots`);

  const rows = slots.map((s) =>
    h(
      'tr',
      {},
      h('td', {}, s.title, h('div', { class: 'muted small' }, label(m.SLOT_TYPES, s.type))),
      h('td', {}, s.start ? s.start.replace('T', ' ') : '—'),
      h('td', { class: 'num' }, s.durationMinutes ? `${Math.round((s.durationMinutes / 60) * 10) / 10} h` : '—'),
      h('td', {}, s.locationName || '—'),
      h('td', { class: 'num' }, `${s.adults} + ${s.children}`),
      h('td', {}, [s.servesAlcohol ? 'alcohol' : null, s.fullMeal ? 'full meal' : null].filter(Boolean).join(', ') || '—'),
      h(
        'td',
        {},
        canEdit
          ? h('button', {
              class: 'link-button',
              onclick: async () => {
                await api.del(`/api/weddings/${w.id}/slots/${s.id}`);
                toast('Slot removed.');
                rerender();
              },
            }, 'Remove')
          : null,
      ),
    ),
  );

  const form = h(
    'form',
    { class: 'panel stack' },
    h('h2', {}, 'Add a slot'),
    h(
      'div',
      { class: 'form-grid' },
      h('label', { 'data-field': 'type' }, 'Type', h('select', { name: 'type', required: true }, options(m.SLOT_TYPES, 'reception'))),
      h('label', { 'data-field': 'title' }, 'Title', h('input', { name: 'title', placeholder: 'Optional' })),
      h('label', { 'data-field': 'start' }, 'Starts', h('input', { name: 'start', type: 'datetime-local' })),
      h('label', { 'data-field': 'durationMinutes' }, 'Duration (minutes)', h('input', { name: 'durationMinutes', type: 'number', min: 0, max: 1440 })),
      h('label', { 'data-field': 'locationName' }, 'Location', h('input', { name: 'locationName' })),
      h('label', { 'data-field': 'adults' }, 'Adults', h('input', { name: 'adults', type: 'number', min: 0, required: true })),
      h('label', { 'data-field': 'children' }, 'Children', h('input', { name: 'children', type: 'number', min: 0, value: 0 })),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'servesAlcohol' }), 'Serves alcohol'),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', name: 'fullMeal' }), 'Full meal'),
      h('label', { 'data-field': 'order' }, 'Order in the day', h('input', { name: 'order', type: 'number', min: 0, max: 100, value: slots.length })),
    ),
    h('div', { class: 'row' }, h('button', { class: 'primary', type: 'submit' }, 'Add slot')),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    data.servesAlcohol = form.elements.servesAlcohol.checked;
    data.fullMeal = form.elements.fullMeal.checked;
    try {
      await api.post(`/api/weddings/${w.id}/slots`, data);
      toast('Slot added.');
      rerender();
    } catch (err) {
      showErrors(form, err.details);
      toast(err.message);
    }
  });

  return h(
    'div',
    { class: 'stack' },
    slots.length
      ? h(
          'table',
          { class: 'data' },
          h('thead', {}, h('tr', {}, ['Slot', 'Starts', 'Duration', 'Location', 'Adults + children', 'Serves', ''].map((t) => h('th', {}, t)))),
          h('tbody', {}, rows),
        )
      : h('p', { class: 'muted' }, 'No slots yet. Add the ceremonies and the reception.'),
    canEdit ? form : null,
  );
}
