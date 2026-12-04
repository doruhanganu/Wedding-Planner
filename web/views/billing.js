// Vendor plan and billing (simulated: nothing is paid, nothing leaves the machine).

import { h, toast, formatDate } from '../dom.js';
import { api, meta } from '../api.js';
import { go } from '../router.js';

const STATUS = { none: 'No plan', active: 'Active', canceled_until_end: 'Canceled, active until the end of the period', ended: 'Ended' };

export async function render({ user, rerender }) {
  if (!user) return go('/signin');
  if (user.role !== 'vendor') return go('/');
  const [b, m] = await Promise.all([api.get('/api/me/billing'), meta()]);
  const tier = m.VENDOR_TIERS.find((t) => t.value === user.tier);

  const act = (action, text, cls) =>
    h('button', {
      class: cls,
      onclick: async () => {
        try {
          await api.post('/api/me/billing', { action });
          toast('Done.');
          rerender();
        } catch (err) {
          toast(err.message);
        }
      },
    }, text);

  return h(
    'div',
    { class: 'stack' },
    h('h1', {}, 'Plan and billing'),
    h(
      'div',
      { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, tier.label), `tier · ${tier.monthly} USD/month or ${tier.leadPrice} USD per lead`),
      h('div', { class: 'stat' }, h('b', {}, STATUS[b.status]), b.accessUntil ? `until ${formatDate(b.accessUntil)}` : 'pay per lead'),
      h('div', { class: 'stat' }, h('b', {}, `${b.totalCharged} USD`), 'charged so far'),
    ),
    h(
      'div',
      { class: 'row' },
      b.status === 'active' ? act('cancel', 'Cancel the monthly plan') : act('subscribe', `Start the monthly plan (${tier.monthly} USD)`, 'primary'),
      act('unlock', b.status === 'active' || b.status === 'canceled_until_end' ? 'Unlock a demo lead (included)' : `Unlock a demo lead (${tier.leadPrice} USD)`),
    ),
    h('p', { class: 'muted small' }, 'The plan renews on the same day each month (the last day in shorter months). Cancel before midnight of the renewal day to stop the next charge.'),
    h(
      'section',
      { class: 'panel' },
      h('h2', {}, 'Charges'),
      b.charges.length
        ? h(
            'table',
            { class: 'data' },
            h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'What'), h('th', { class: 'num' }, 'USD'))),
            h(
              'tbody',
              {},
              [...b.charges].reverse().map((c) =>
                h('tr', {}, h('td', {}, c.at.replace('T', ' ').slice(0, 16)), h('td', {}, c.kind === 'lead' ? 'Lead unlock' : `Monthly plan until ${formatDate(c.periodEnd)}`), h('td', { class: 'num' }, String(c.amount))),
              ),
            ),
          )
        : h('p', { class: 'muted' }, 'No charges yet.'),
    ),
  );
}
