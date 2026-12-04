// End-to-end tests of the HTTP API against a real server on a random local port.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openStore } from '../server/store.js';
import { generateDemo, seedStore } from '../server/seed.js';
import { createApp } from '../server/app.js';

let server;
let base;
let port;
let now = new Date('2026-12-01T09:00:00Z');
const store = openStore(null);
const demo = generateDemo();
seedStore(store, demo);
const userId = (email) => demo.users.find((u) => u.email === email).id;
const WED = demo.weddings[0].id;

before(async () => {
  server = createApp({ store, clock: () => now, port: () => port }).server();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
});
after(() => server.close());

async function call(method, path, body, cookie) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0], headers: res.headers };
}

async function signIn(email) {
  const r = await call('POST', '/api/session', { userId: userId(email) });
  assert.equal(r.status, 200);
  return r.cookie;
}

/** A raw request, for paths and headers fetch() would clean up. */
function raw(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

test('static files are served with a strict CSP, and nothing outside the public folders', async () => {
  const index = await fetch(base + '/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(base + '/shared/seating.js')).status, 200);
  assert.equal((await fetch(base + '/%2e%2e/package.json')).status, 404);
  assert.equal(await raw('/../server/store.js'), 404);
});

test('odd paths, cookies and host names get a clear error and the server keeps running', async () => {
  assert.equal(await raw('//'), 400);
  assert.equal(await raw('//evil.example/x'), 400);
  assert.equal(await raw('/%zz'), 400);
  assert.equal(await raw('/api/session', { cookie: 'wp_session=%zz' }), 200);
  assert.equal(await raw('/', { host: 'evil.example' }), 421);
  assert.equal((await call('PUT', '/api/weddings')).status, 405);
  assert.equal((await call('GET', '/api/nothing')).status, 404);
  assert.equal((await fetch(base + '/')).status, 200);
});

test('bodies must be JSON objects of reasonable size', async () => {
  const cookie = await signIn('mara@wedding.example');
  const res = await fetch(`${base}/api/weddings`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Cookie: cookie }, body: 'x' });
  assert.equal(res.status, 415);
  const bad = await fetch(`${base}/api/weddings`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{' });
  assert.equal(bad.status, 400);
  const big = await fetch(`${base}/api/weddings`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ name: 'x'.repeat(300_000) }) });
  assert.equal(big.status, 413);
  assert.equal((await call('PATCH', `/api/weddings/${WED}`, [1, 2], cookie)).status, 400);
});

test('signed-out users get 401; vendors cannot open weddings', async () => {
  assert.equal((await call('GET', '/api/weddings')).status, 401);
  const vendor = await signIn('office@lindenhall.example');
  assert.equal((await call('GET', '/api/weddings', null, vendor)).status, 403);
});

test('a couple creates a wedding, adds a schedule and guests, and gets a plan', async () => {
  const cookie = await signIn('nora@wedding.example');
  const created = await call('POST', '/api/weddings', { name: 'Test & Wedding', region: 'east_plains', totalBudget: 20000 }, cookie);
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal(created.data.myPermission, 'owner');

  const invalid = await call('POST', `/api/weddings/${id}/slots`, { type: 'party', adults: -3 }, cookie);
  assert.equal(invalid.status, 422);
  assert.ok(invalid.data.details.type && invalid.data.details.adults);

  const slot = await call('POST', `/api/weddings/${id}/slots`, { type: 'reception', adults: 90, children: 8, durationMinutes: 480, servesAlcohol: true, fullMeal: true }, cookie);
  assert.equal(slot.status, 201);
  const hh = await call('POST', `/api/weddings/${id}/households`, { name: 'The Rusanu family', side: 'partner_a', guests: [{ name: 'Ilinca Rusanu' }, { name: 'Petru Rusanu', ageGroup: 'senior' }] }, cookie);
  assert.equal(hh.status, 201);

  const plan = await call('GET', `/api/weddings/${id}/plan`, null, cookie);
  assert.equal(plan.status, 200);
  assert.equal(plan.data.slots[0].drinks.beerBottles, 119); // 90 x 0.75 x 8 x 20% = 108, +10%
  assert.equal(plan.data.budget.categories.reduce((a, c) => a + c.amount, 0), 20000);
  assert.ok(plan.data.warnings.some((w) => w.code === 'guest_mismatch'));

  const patched = await call('PATCH', `/api/weddings/${id}`, { style: 'boho', budgetPriorities: ['music'] }, cookie);
  assert.equal(patched.data.style, 'boho');
  assert.equal(patched.data.name, 'Test & Wedding');

  assert.equal((await call('DELETE', `/api/weddings/${id}/households/${hh.data.id}`, null, cookie)).status, 200);
  assert.equal((await call('DELETE', `/api/weddings/${id}`, null, cookie)).status, 200);
  assert.equal((await call('GET', `/api/weddings/${id}`, null, cookie)).status, 404);
  assert.equal(store.find('slots', (s) => s.weddingId === id).length, 0);
});

test('seating: the editor runs the greedy plan; it is valid and covers every guest', async () => {
  const cookie = await signIn('elena@family.example'); // editor
  const r = await call('POST', `/api/weddings/${WED}/seating`, null, cookie);
  assert.equal(r.status, 200);
  assert.equal(r.data.solver, 'greedy');
  assert.equal(r.data.score.feasible, true);
  const seated = r.data.tables.reduce((a, t) => a + t.guests.length, 0) + r.data.unseated.length;
  assert.equal(seated, demo.guests.length);
  assert.equal(r.data.stale, false);

  const g = demo.guests;
  const rules = await call('PATCH', `/api/weddings/${WED}/seating-rules`, { apart: [[g[0].id, g[0].id]] }, cookie);
  assert.equal(rules.status, 422);
  const unknown = await call('PATCH', `/api/weddings/${WED}/seating-rules`, { together: [[g[0].id, 'gst_ffffffffffff']] }, cookie);
  assert.equal(unknown.status, 422);
});

test('permissions: viewers see no money and change nothing; editors cannot manage members; strangers see nothing', async () => {
  const viewer = await signIn('victor@friends.example');
  const list = await call('GET', '/api/weddings', null, viewer);
  assert.equal(list.data.length, 1);
  assert.equal(list.data[0].totalBudget, null);
  const plan = await call('GET', `/api/weddings/${WED}/plan`, null, viewer);
  assert.equal(plan.data.budget, null);
  assert.equal((await call('PATCH', `/api/weddings/${WED}`, { name: 'Hacked' }, viewer)).status, 403);
  assert.equal((await call('POST', `/api/weddings/${WED}/seating`, null, viewer)).status, 403);
  assert.equal(store.find('members', (m) => m.email === 'victor@friends.example')[0].status, 'active');

  const editor = await signIn('tudor@wedding.example');
  assert.equal((await call('POST', `/api/weddings/${WED}/members`, { email: 'x@y.example', role: 'parent', permission: 'editor' }, editor)).status, 403);

  const stranger = await signIn('nora@wedding.example');
  assert.equal((await call('GET', `/api/weddings/${WED}`, null, stranger)).status, 404);
  assert.equal((await call('GET', `/api/weddings/${WED}/households`, null, stranger)).status, 404);

  const owner = await signIn('mara@wedding.example');
  const added = await call('POST', `/api/weddings/${WED}/members`, { email: 'Aunt@Family.example', role: 'parent', permission: 'viewer' }, owner);
  assert.equal(added.status, 201);
  assert.equal(added.data.email, 'aunt@family.example');
  assert.equal((await call('POST', `/api/weddings/${WED}/members`, { email: 'aunt@family.example', role: 'parent', permission: 'viewer' }, owner)).status, 409);
  const ownerRow = store.find('members', (m) => m.weddingId === WED && m.permission === 'owner')[0];
  assert.equal((await call('DELETE', `/api/weddings/${WED}/members/${ownerRow.id}`, null, owner)).status, 409);
  assert.equal((await call('DELETE', `/api/weddings/${WED}/members/${added.data.id}`, null, owner)).status, 200);
});

test('vendor billing: subscribe, free unlocks, cancel, charges on the anchor day', async () => {
  const cookie = await signIn('hello@petalmoss.example'); // basic tier, pay per lead so far
  let b = await call('GET', '/api/me/billing', null, cookie);
  assert.equal(b.data.status, 'none');
  assert.equal(b.data.totalCharged, 4);

  now = new Date('2027-01-31T10:00:00Z');
  b = await call('POST', '/api/me/billing', { action: 'subscribe' }, cookie);
  assert.equal(b.data.status, 'active');
  assert.equal(b.data.accessUntil, '2027-02-28');
  assert.equal((await call('POST', '/api/me/billing', { action: 'subscribe' }, cookie)).status, 409);
  b = await call('POST', '/api/me/billing', { action: 'unlock' }, cookie);
  assert.equal(b.data.totalCharged, 24); // 2 + 2 + 20, the unlock was free

  now = new Date('2027-03-05T10:00:00Z');
  b = await call('GET', '/api/me/billing', null, cookie);
  assert.equal(b.data.accessUntil, '2027-03-31');
  assert.equal(b.data.totalCharged, 44);
  b = await call('POST', '/api/me/billing', { action: 'cancel' }, cookie);
  assert.equal(b.data.status, 'canceled_until_end');
  assert.equal((await call('POST', '/api/me/billing', { action: 'refund' }, cookie)).status, 422);
});
