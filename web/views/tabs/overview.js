// Overview: the wedding's details. Everything except the name and region is optional.

import { h, options, showErrors, toast } from '../../dom.js';
import { api } from '../../api.js';
import { go } from '../../router.js';

export async function render({ wedding: w, meta: m, canEdit, rerender }) {
  const seasonFields = h(
    'div',
    { class: 'form-grid' },
    h('label', { 'data-field': 'estimatedSeason' }, 'Season', h('select', { name: 'estimatedSeason' }, options(m.SEASONS.map((s) => ({ value: s, label: s })), w.estimatedSeason ?? '', 'Choose'))),
    h('label', { 'data-field': 'estimatedYear' }, 'Year', h('input', { name: 'estimatedYear', type: 'number', min: 2020, max: 2100, value: w.estimatedYear ?? '' })),
  );
  const dateField = h('label', { 'data-field': 'weddingDate' }, 'Date', h('input', { name: 'weddingDate', type: 'date', value: w.weddingDate ?? '' }));
  const status = h('select', { name: 'dateStatus' }, options(m.DATE_STATUS.map((s) => ({ value: s, label: s })), w.dateStatus));
  const sync = () => {
    dateField.hidden = status.value !== 'set';
    seasonFields.hidden = status.value !== 'estimated';
  };
  status.addEventListener('change', sync);
  sync();

  const priorities = [0, 1, 2].map((i) =>
    h('label', {}, `Priority ${i + 1}`, h('select', { name: `priority${i}` }, options(m.BUDGET_CATEGORIES, w.budgetPriorities[i] ?? '', 'None'))),
  );

  const form = h(
    'form',
    { class: 'panel stack' },
    h(
      'div',
      { class: 'form-grid' },
      h('label', { 'data-field': 'name' }, 'Name', h('input', { name: 'name', value: w.name, required: true })),
      h('label', { 'data-field': 'region' }, 'Region', h('select', { name: 'region' }, options(m.REGIONS, w.region))),
      h('label', { 'data-field': 'style' }, 'Style', h('select', { name: 'style' }, options(m.STYLES, w.style))),
      h('label', { 'data-field': 'dateStatus' }, 'Date', status),
      dateField,
    ),
    seasonFields,
    w.budgetHidden
      ? null
      : h(
          'div',
          { class: 'form-grid' },
          h('label', { 'data-field': 'totalBudget' }, 'Total budget (USD)', h('input', { name: 'totalBudget', type: 'number', min: 0, value: w.totalBudget ?? '' })),
          h('label', { 'data-field': 'drinkMode' }, 'Drinks', h('select', { name: 'drinkMode' }, options(m.DRINK_MODES, w.drinkMode))),
          ...priorities,
        ),
    h('p', { class: 'muted small' }, m.STYLES.find((s) => s.value === w.style)?.description ?? ''),
    canEdit ? h('div', { class: 'row' }, h('button', { class: 'primary', type: 'submit' }, 'Save')) : null,
  );
  for (const el of form.elements) el.disabled = !canEdit;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const body = {
      name: data.name,
      region: data.region,
      style: data.style,
      dateStatus: data.dateStatus,
      weddingDate: data.weddingDate || null,
      estimatedSeason: data.estimatedSeason || null,
      estimatedYear: data.estimatedYear || null,
    };
    if (!w.budgetHidden) {
      body.totalBudget = data.totalBudget === '' ? null : data.totalBudget;
      body.drinkMode = data.drinkMode;
      body.budgetPriorities = [...new Set([data.priority0, data.priority1, data.priority2].filter(Boolean))];
    }
    try {
      await api.patch(`/api/weddings/${w.id}`, body);
      toast('Saved.');
      rerender();
    } catch (err) {
      showErrors(form, err.details);
      toast(err.message);
    }
  });

  let armed = false;
  const del = h('button', {
    type: 'button',
    onclick: async () => {
      if (!armed) {
        armed = true;
        del.textContent = 'Click again to delete everything';
        return;
      }
      await api.del(`/api/weddings/${w.id}`);
      toast('Wedding deleted.');
      go('/');
    },
  }, 'Delete this wedding');

  return h(
    'div',
    { class: 'stack' },
    h(
      'div',
      { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, String(w.guestCount)), 'guests'),
      h('div', { class: 'stat' }, h('b', {}, String(w.slotCount)), 'slots in the schedule'),
      h('div', { class: 'stat' }, h('b', {}, w.myPermission), `your access (${w.myRole})`),
    ),
    form,
    w.myPermission === 'owner' ? h('div', { class: 'row' }, del) : null,
  );
}
