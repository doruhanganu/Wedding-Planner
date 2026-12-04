// HTTP layer: static files for the web app, a small JSON API and demo sign-in.
// No framework; node:http only.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createService, HttpError } from './service.js';
import { ROOT } from './paths.js';
import { SLOT_TYPES, STYLES, DATE_STATUS, SEASONS, DRINK_MODES, REGIONS, BUDGET_CATEGORIES, MEMBER_ROLES, AGE_GROUPS, LANGUAGES, SIDES, VENDOR_TIERS } from '../shared/config.js';

const STATIC = { '/shared/': path.join(ROOT, 'shared'), '/': path.join(ROOT, 'web') };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const MAX_BODY = 256 * 1024;
const COOKIE = 'wp_session';
const META = { SLOT_TYPES, STYLES, DATE_STATUS, SEASONS, DRINK_MODES, REGIONS, BUDGET_CATEGORIES, MEMBER_ROLES, AGE_GROUPS, LANGUAGES, SIDES, VENDOR_TIERS };

const W = '(wed_[0-9a-f]{12})';
const ID = '([a-z]+_[0-9a-f]{12})';

export function createApp({ store, clock = () => new Date(), port = null }) {
  const service = createService(store, clock);
  const sessions = new Map(); // token -> userId (demo sign-in, kept in memory)

  function currentUser(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    const userId = token && sessions.get(token);
    return userId ? store.get('users', userId) : null;
  }

  const routes = [
    ['GET', /^\/api\/meta$/, () => META],
    ['GET', /^\/api\/demo-accounts$/, () => store.all('users').map(({ id, name, role, email }) => ({ id, name, role, email }))],
    ['GET', /^\/api\/session$/, ({ user }) => ({ user: user && publicUser(user) })],
    [
      'POST',
      /^\/api\/session$/,
      ({ body, res }) => {
        const user = store.get('users', String(body?.userId ?? ''));
        if (!user) throw new HttpError(404, 'Unknown account.');
        const token = randomBytes(24).toString('base64url');
        sessions.set(token, user.id);
        res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`);
        return { user: publicUser(user) };
      },
    ],
    [
      'DELETE',
      /^\/api\/session$/,
      ({ req, res }) => {
        sessions.delete(parseCookies(req.headers.cookie)[COOKIE]);
        res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
        return { user: null };
      },
    ],
    ['GET', /^\/api\/weddings$/, ({ user }) => service.listWeddings(user)],
    ['POST', /^\/api\/weddings$/, ({ user, body }) => service.createWedding(user, body), 201],
    ['GET', new RegExp(`^/api/weddings/${W}$`), ({ user, m }) => service.getWedding(user, m[1])],
    ['PATCH', new RegExp(`^/api/weddings/${W}$`), ({ user, m, body }) => service.updateWedding(user, m[1], body)],
    ['DELETE', new RegExp(`^/api/weddings/${W}$`), ({ user, m }) => service.deleteWedding(user, m[1])],
    ['GET', new RegExp(`^/api/weddings/${W}/slots$`), ({ user, m }) => service.listSlots(user, m[1])],
    ['POST', new RegExp(`^/api/weddings/${W}/slots$`), ({ user, m, body }) => service.createSlot(user, m[1], body), 201],
    ['PATCH', new RegExp(`^/api/weddings/${W}/slots/${ID}$`), ({ user, m, body }) => service.updateSlot(user, m[1], m[2], body)],
    ['DELETE', new RegExp(`^/api/weddings/${W}/slots/${ID}$`), ({ user, m }) => service.deleteSlot(user, m[1], m[2])],
    ['GET', new RegExp(`^/api/weddings/${W}/households$`), ({ user, m }) => service.listHouseholds(user, m[1])],
    ['POST', new RegExp(`^/api/weddings/${W}/households$`), ({ user, m, body }) => service.createHousehold(user, m[1], body), 201],
    ['DELETE', new RegExp(`^/api/weddings/${W}/households/${ID}$`), ({ user, m }) => service.deleteHousehold(user, m[1], m[2])],
    ['GET', new RegExp(`^/api/weddings/${W}/plan$`), ({ user, m }) => service.plan(user, m[1])],
    ['PATCH', new RegExp(`^/api/weddings/${W}/seating-rules$`), ({ user, m, body }) => service.updateSeatingRules(user, m[1], body)],
    ['GET', new RegExp(`^/api/weddings/${W}/seating$`), ({ user, m }) => service.getSeating(user, m[1])],
    ['POST', new RegExp(`^/api/weddings/${W}/seating$`), ({ user, m }) => service.runSeating(user, m[1])],
    ['GET', new RegExp(`^/api/weddings/${W}/members$`), ({ user, m }) => service.listMembers(user, m[1])],
    ['POST', new RegExp(`^/api/weddings/${W}/members$`), ({ user, m, body }) => service.addMember(user, m[1], body), 201],
    ['PATCH', new RegExp(`^/api/weddings/${W}/members/${ID}$`), ({ user, m, body }) => service.updateMember(user, m[1], m[2], body)],
    ['DELETE', new RegExp(`^/api/weddings/${W}/members/${ID}$`), ({ user, m }) => service.removeMember(user, m[1], m[2])],
    ['GET', /^\/api\/me\/billing$/, ({ user }) => service.billing(user)],
    ['POST', /^\/api\/me\/billing$/, ({ user, body }) => service.billingAction(user, body)],
  ];

  async function handle(req, res) {
    try {
      // Only our own host names: blocks DNS rebinding from other sites.
      // `port` may be a function, for servers that listen on a random port (tests).
      const host = req.headers.host ?? '';
      const p = typeof port === 'function' ? port() : port;
      if (p !== null && host !== `127.0.0.1:${p}` && host !== `localhost:${p}`) throw new HttpError(421, 'Wrong host.');
      if (!req.url.startsWith('/') || req.url.startsWith('//')) throw new HttpError(400, 'Bad path.');
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        let allowed = false;
        for (const [method, pattern, fn, status = 200] of routes) {
          const m = url.pathname.match(pattern);
          if (!m) continue;
          allowed = true;
          if (req.method !== method) continue;
          const body = method === 'GET' || method === 'DELETE' ? null : await readJson(req);
          const result = await fn({ req, res, url, m, body, user: currentUser(req) });
          return sendJson(res, status, result);
        }
        throw new HttpError(allowed ? 405 : 404, allowed ? 'Method not allowed.' : 'Not found.');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
      return await serveStatic(url.pathname, res);
    } catch (err) {
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message, details: err.details });
      console.error(err);
      return sendJson(res, 500, { error: 'Something went wrong.' });
    }
  }

  return { handle, server: () => http.createServer(handle), service };
}

function publicUser(u) {
  return { id: u.id, name: u.name, role: u.role, email: u.email, tier: u.tier ?? null };
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // A badly encoded cookie is ignored, not a crash.
    }
  }
  return out;
}

async function readJson(req) {
  const length = req.headers['content-length'];
  if (!req.headers['transfer-encoding'] && (length === undefined || length === '0')) return {}; // no body at all
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request too large.');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data ?? null));
}

async function serveStatic(pathname, res) {
  const prefix = pathname.startsWith('/shared/') ? '/shared/' : '/';
  const base = STATIC[prefix];
  let rel;
  try {
    rel = decodeURIComponent(pathname.slice(prefix.length));
  } catch {
    throw new HttpError(400, 'Bad path.');
  }
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(base, rel);
  // Never serve anything outside the two public folders.
  if (file !== base && !file.startsWith(base + path.sep)) throw new HttpError(404, 'Not found.');
  let data;
  try {
    data = await fs.readFile(file);
  } catch {
    throw new HttpError(404, 'Not found.');
  }
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(data);
}
