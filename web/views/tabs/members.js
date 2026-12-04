// Members: who can see and edit this wedding. Only the owner can invite, change or remove.

import { h, options, showErrors, toast } from '../../dom.js';
import { api } from '../../api.js';

export async function render({ wedding: w, meta: m, rerender }) {
  const members = await api.get(`/api/weddings/${w.id}/members`);
  const isOwner = w.myPermission === 'owner';
  const roleOpts = m.MEMBER_ROLES.map((r) => ({ value: r, label: r.replaceAll('_', ' ') }));
  const permOpts = ['editor', 'viewer'].map((p) => ({ value: p, label: p }));

  const rows = members.map((mem) => {
    const editable = isOwner && mem.permission !== 'owner';
    const perm = h('select', { disabled: !editable }, options(mem.permission === 'owner' ? [{ value: 'owner', label: 'owner' }] : permOpts, mem.permission));
    perm.addEventListener('change', async () => {
      await api.patch(`/api/weddings/${w.id}/members/${mem.id}`, { permission: perm.value });
      toast('Access changed.');
    });
    return h(
      'tr',
      {},
      h('td', {}, mem.email),
      h('td', {}, mem.role.replaceAll('_', ' ')),
      h('td', {}, perm),
      h('td', {}, h('span', { class: `badge ${mem.status === 'active' ? 'good' : 'warn'}` }, mem.status)),
      h(
        'td',
        {},
        editable
          ? h('button', {
              class: 'link-button',
              onclick: async () => {
                await api.del(`/api/weddings/${w.id}/members/${mem.id}`);
                toast('Member removed.');
                rerender();
              },
            }, 'Remove')
          : null,
      ),
    );
  });

  const form = h(
    'form',
    { class: 'panel stack' },
    h('h2', {}, 'Invite someone'),
    h('p', { class: 'muted small' }, 'In this local demo the invitation is accepted the first time that email signs in.'),
    h(
      'div',
      { class: 'form-grid' },
      h('label', { 'data-field': 'email' }, 'Email', h('input', { name: 'email', type: 'email', required: true, placeholder: 'name@family.example' })),
      h('label', { 'data-field': 'role' }, 'Role', h('select', { name: 'role' }, options(roleOpts, 'parent'))),
      h('label', { 'data-field': 'permission' }, 'Access', h('select', { name: 'permission' }, options(permOpts, 'viewer'))),
      h('button', { class: 'primary', type: 'submit' }, 'Invite'),
    ),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/weddings/${w.id}/members`, Object.fromEntries(new FormData(form)));
      toast('Invitation added.');
      rerender();
    } catch (err) {
      showErrors(form, err.details);
      toast(err.message);
    }
  });

  return h(
    'div',
    { class: 'stack' },
    h(
      'table',
      { class: 'data' },
      h('thead', {}, h('tr', {}, ['Email', 'Role', 'Access', 'Status', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows),
    ),
    h('p', { class: 'muted small' }, 'Editors change everything except members. Viewers see the plan without the budget.'),
    isOwner ? form : null,
  );
}
