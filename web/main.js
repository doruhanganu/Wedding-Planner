// App shell: navigation, session, routing to views.

import { h, clear, toast } from './dom.js';
import { api } from './api.js';
import { parseHash, go } from './router.js';

const VIEWS = {
  '': () => import('./views/home.js'),
  signin: () => import('./views/signin.js'),
  wedding: () => import('./views/wedding.js'),
  billing: () => import('./views/billing.js'),
};

const state = { user: null };

async function refreshSession() {
  state.user = (await api.get('/api/session')).user;
  renderNav();
}

function renderNav() {
  const nav = clear(document.getElementById('nav'));
  if (!state.user) {
    nav.append(h('a', { href: '#/signin' }, 'Sign in'));
    return;
  }
  if (state.user.role === 'couple') nav.append(h('a', { href: '#/' }, 'My weddings'));
  if (state.user.role === 'vendor') nav.append(h('a', { href: '#/billing' }, 'Plan and billing'));
  nav.append(
    h('span', { class: 'muted small' }, state.user.name),
    h('button', {
      class: 'link-button',
      onclick: async () => {
        await api.del('/api/session');
        await refreshSession();
        toast('Signed out.');
        go('/signin');
      },
    }, 'Sign out'),
  );
}

let renderToken = 0;
async function render() {
  const token = ++renderToken;
  const route = parseHash(location.hash);
  const load = VIEWS[route.parts[0] ?? ''];
  const main = document.getElementById('view');
  if (!load) {
    clear(main).append(h('h1', {}, 'Page not found'), h('a', { href: '#/' }, 'Back to the start page'));
    return;
  }
  try {
    const mod = await load();
    const node = await mod.render({ route, user: state.user, refreshSession, rerender: render });
    if (token !== renderToken || !node) return; // a newer navigation started, or the view redirected
    clear(main).append(node);
    main.focus();
  } catch (err) {
    if (token !== renderToken) return;
    if (err.status === 401) return go('/signin');
    clear(main).append(h('h1', {}, 'Something went wrong'), h('p', { class: 'error' }, err.message));
  }
}

window.addEventListener('hashchange', render);
await refreshSession();
await render();
