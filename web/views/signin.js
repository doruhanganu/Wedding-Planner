// Demo sign-in: pick one of the invented accounts. There are no passwords in this local demo.

import { h } from '../dom.js';
import { api } from '../api.js';
import { go } from '../router.js';

export async function render({ refreshSession }) {
  const accounts = await api.get('/api/demo-accounts');
  const button = (a) =>
    h('button', {
      onclick: async () => {
        await api.post('/api/session', { userId: a.id });
        await refreshSession();
        go(a.role === 'vendor' ? '/billing' : '/');
      },
    }, a.name);
  const group = (role, title, note) =>
    h('section', { class: 'panel stack' }, h('h2', {}, title), h('p', { class: 'muted small' }, note), h('div', { class: 'row' }, accounts.filter((a) => a.role === role).map(button)));
  return h(
    'div',
    { class: 'stack' },
    h('h1', {}, 'Sign in'),
    group('couple', 'Couples and family', 'Owners, editors and viewers of a wedding see different things.'),
    group('vendor', 'Vendors', 'Vendors manage a simulated monthly plan and lead unlocks.'),
  );
}
