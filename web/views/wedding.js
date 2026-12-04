// One wedding: tabs for overview, slots, guests, plan, seating and members.
// Route: #/wedding/<id>/<tab>

import { h } from '../dom.js';
import { api, meta } from '../api.js';
import { go } from '../router.js';

const TABS = [
  ['overview', 'Overview', () => import('./tabs/overview.js')],
  ['slots', 'Schedule', () => import('./tabs/slots.js')],
  ['guests', 'Guests', () => import('./tabs/guests.js')],
  ['plan', 'Plan', () => import('./tabs/plan.js')],
  ['seating', 'Seating', () => import('./tabs/seating.js')],
  ['members', 'Members', () => import('./tabs/members.js')],
];

export async function render({ route, user, rerender }) {
  if (!user) return go('/signin');
  const [, id, tab = 'overview'] = route.parts;
  const entry = TABS.find(([key]) => key === tab);
  if (!entry) return go(`/wedding/${id}/overview`);
  const [wedding, m] = await Promise.all([api.get(`/api/weddings/${encodeURIComponent(id)}`), meta()]);
  const mod = await entry[2]();
  const canEdit = wedding.myPermission !== 'viewer';
  const body = await mod.render({ wedding, meta: m, canEdit, rerender, route });
  return h(
    'div',
    {},
    h('h1', {}, wedding.name),
    h(
      'nav',
      { class: 'tabs', 'aria-label': 'Wedding sections' },
      TABS.map(([key, text]) => h('a', { href: `#/wedding/${wedding.id}/${key}`, class: key === tab ? 'active' : null, 'aria-current': key === tab ? 'page' : null }, text)),
    ),
    canEdit ? null : h('p', { class: 'muted small' }, 'You can view this wedding but not change it.'),
    body,
  );
}
