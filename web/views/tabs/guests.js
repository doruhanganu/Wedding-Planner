// Guest list by household, plus the seating wishes: who would like to sit together and who must
// be kept apart.

import { h, options, showErrors, toast } from '../../dom.js';
import { api } from '../../api.js';

export async function render({ wedding: w, meta: m, canEdit, rerender }) {
  const households = await api.get(`/api/weddings/${w.id}/households`);
  const guests = households.flatMap((hh) => hh.guests);
  const nameOf = new Map(guests.map((g) => [g.id, g.name]));
  const ageOpts = m.AGE_GROUPS.map((a) => ({ value: a, label: a }));
  const langOpts = m.LANGUAGES.map((l) => ({ value: l, label: l }));
  const sideOpts = m.SIDES.map((s) => ({ value: s, label: s.replace('_', ' ') }));

  const list = h(
    'table',
    { class: 'data' },
    h('thead', {}, h('tr', {}, ['Household', 'Side', 'Guests', ''].map((t) => h('th', {}, t)))),
    h(
      'tbody',
      {},
      households.map((hh) =>
        h(
          'tr',
          {},
          h('td', {}, hh.name),
          h('td', {}, hh.side.replace('_', ' ')),
          h('td', {}, hh.guests.map((g) => `${g.name} (${g.ageGroup}, ${g.language})`).join(' · ')),
          h(
            'td',
            {},
            canEdit
              ? h('button', {
                  class: 'link-button',
                  onclick: async () => {
                    await api.del(`/api/weddings/${w.id}/households/${hh.id}`);
                    toast('Household removed.');
                    rerender();
                  },
                }, 'Remove')
              : null,
          ),
        ),
      ),
    ),
  );

  // Add a household with 1-12 guests.
  const rowsBox = h('div', { class: 'stack' });
  const addRow = () => {
    const i = rowsBox.children.length;
    rowsBox.append(
      h(
        'div',
        { class: 'guest-row' },
        h('label', { 'data-field': `guests.${i}.name` }, 'Guest name', h('input', { name: 'gname', required: true })),
        h('label', {}, 'Age group', h('select', { name: 'gage' }, options(ageOpts, 'adult'))),
        h('label', {}, 'Language', h('select', { name: 'glang' }, options(langOpts, 'en'))),
        h('span', {}),
      ),
    );
  };
  addRow();
  const form = h(
    'form',
    { class: 'panel stack' },
    h('h2', {}, 'Add a household'),
    h(
      'div',
      { class: 'form-grid' },
      h('label', { 'data-field': 'name' }, 'Household name', h('input', { name: 'name', required: true, placeholder: 'The Albescu family' })),
      h('label', { 'data-field': 'side' }, 'Side', h('select', { name: 'side' }, options(sideOpts, 'both'))),
    ),
    rowsBox,
    h(
      'div',
      { class: 'row', 'data-field': 'guests' },
      h('button', { type: 'button', onclick: () => rowsBox.children.length < 12 && addRow() }, 'Another guest'),
      h('button', { class: 'primary', type: 'submit' }, 'Add household'),
    ),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const names = form.querySelectorAll('[name=gname]');
    const ages = form.querySelectorAll('[name=gage]');
    const langs = form.querySelectorAll('[name=glang]');
    const body = {
      name: form.elements.name.value,
      side: form.elements.side.value,
      guests: [...names].map((n, i) => ({ name: n.value, ageGroup: ages[i].value, language: langs[i].value })),
    };
    try {
      await api.post(`/api/weddings/${w.id}/households`, body);
      toast('Household added.');
      rerender();
    } catch (err) {
      showErrors(form, err.details);
      toast(err.message);
    }
  });

  // Seating wishes.
  const guestOpts = guests.map((g) => ({ value: g.id, label: g.name })).sort((a, b) => a.label.localeCompare(b.label));
  const rules = w.seatingRules;
  const pairList = (key, title, note) => {
    const a = h('select', {}, options(guestOpts, '', 'Guest'));
    const b = h('select', {}, options(guestOpts, '', 'Guest'));
    const save = async (pairs) => {
      try {
        await api.patch(`/api/weddings/${w.id}/seating-rules`, { [key]: pairs });
        toast('Saved.');
        rerender();
      } catch (err) {
        toast(err.message);
      }
    };
    return h(
      'section',
      { class: 'panel stack' },
      h('h2', {}, `${title} (${rules[key].length})`),
      h('p', { class: 'muted small' }, note),
      h(
        'ul',
        { class: 'small' },
        rules[key].slice(0, 50).map((p, i) =>
          h(
            'li',
            {},
            `${nameOf.get(p[0]) ?? p[0]} + ${nameOf.get(p[1]) ?? p[1]} `,
            canEdit ? h('button', { class: 'link-button', onclick: () => save(rules[key].filter((_, j) => j !== i)) }, 'remove') : null,
          ),
        ),
        rules[key].length > 50 ? h('li', { class: 'muted' }, `and ${rules[key].length - 50} more`) : null,
      ),
      canEdit
        ? h('div', { class: 'row' }, a, b, h('button', { type: 'button', onclick: () => a.value && b.value && save([...rules[key], [a.value, b.value]]) }, 'Add pair'))
        : null,
    );
  };

  return h(
    'div',
    { class: 'stack' },
    h('p', { class: 'muted' }, `${guests.length} guests in ${households.length} households.`),
    households.length ? list : null,
    canEdit ? form : null,
    pairList('together', 'Would like to sit together', 'Soft wish: the seating plan tries to keep these pairs at one table.'),
    pairList('apart', 'Must be kept apart', 'Hard rule: these two never share a table.'),
  );
}
