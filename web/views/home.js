// The couple's weddings, and a form to start a new one.

import { h, options, showErrors, toast, formatDate } from '../dom.js';
import { api, meta } from '../api.js';
import { go } from '../router.js';
import { label } from '/shared/config.js';

export async function render({ user }) {
  if (!user) return go('/signin');
  if (user.role !== 'couple') return go('/billing');
  const [weddings, m] = await Promise.all([api.get('/api/weddings'), meta()]);

  const form = h(
    'form',
    { class: 'panel stack' },
    h('h2', {}, 'Start a new wedding'),
    h(
      'div',
      { class: 'form-grid' },
      h('label', { 'data-field': 'name' }, 'Name', h('input', { name: 'name', placeholder: 'Ana & Radu', required: true })),
      h('label', { 'data-field': 'region' }, 'Region', h('select', { name: 'region', required: true }, options(m.REGIONS, '', 'Choose a region'))),
      h('label', { 'data-field': 'style' }, 'Style', h('select', { name: 'style' }, options(m.STYLES, 'classic'))),
      h('button', { class: 'primary', type: 'submit' }, 'Create'),
    ),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      const w = await api.post('/api/weddings', data);
      toast('Wedding created.');
      go(`/wedding/${w.id}/overview`);
    } catch (err) {
      showErrors(form, err.details);
      toast(err.message);
    }
  });

  const when = (w) =>
    w.dateStatus === 'set' ? formatDate(w.weddingDate) : w.dateStatus === 'estimated' ? `${w.estimatedSeason} ${w.estimatedYear}` : 'Date not decided';
  return h(
    'div',
    { class: 'stack' },
    h('h1', {}, 'My weddings'),
    weddings.length === 0
      ? h('p', { class: 'muted' }, 'No weddings yet.')
      : h(
          'div',
          { class: 'grid' },
          weddings.map((w) =>
            h(
              'article',
              { class: 'card' },
              h('h3', {}, h('a', { href: `#/wedding/${w.id}/overview` }, w.name)),
              h('div', { class: 'muted small' }, `${when(w)} · ${label(m.REGIONS, w.region)}`),
              h('div', { class: 'row small' }, h('span', {}, `${w.guestCount} guests`), h('span', {}, `${w.slotCount} slots`), h('span', { class: 'badge' }, w.myPermission)),
            ),
          ),
        ),
    form,
  );
}
