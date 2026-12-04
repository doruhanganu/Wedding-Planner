// Service layer: what the API does, with access rules. Plain functions over the store; no HTTP.

import { randomBytes } from 'node:crypto';
import { validateWedding, validateSlot, validateHousehold, validateMember, hasErrors, isObject } from '../shared/validate.js';
import { computePlan } from '../shared/quantities.js';
import { greedySeating, scoreSeating, suggestTables, validateProblem } from '../shared/seating.js';
import { planStatus, tierInfo } from '../shared/billing.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const newId = (prefix) => `${prefix}_${randomBytes(6).toString('hex')}`;
const RANK = { viewer: 0, editor: 1, owner: 2 };

export function createService(store, clock = () => new Date()) {
  const now = () => clock().toISOString();

  function requireUser(user, role) {
    if (!user) throw new HttpError(401, 'Sign in first.');
    if (role && user.role !== role) throw new HttpError(403, 'Not available for this account.');
    return user;
  }

  /** The caller's membership of a wedding, or 404 (a wedding you can't see doesn't exist for you). */
  function access(user, weddingId, needed = 'viewer') {
    requireUser(user, 'couple');
    const wedding = store.get('weddings', weddingId);
    const member = wedding && store.find('members', (m) => m.weddingId === weddingId && m.email === user.email)[0];
    if (!member) throw new HttpError(404, 'Wedding not found.');
    if (RANK[member.permission] < RANK[needed]) throw new HttpError(403, `This needs ${needed} access.`);
    return { wedding, member };
  }

  function check(result) {
    if (hasErrors(result.errors)) throw new HttpError(422, 'Please check the highlighted fields.', result.errors);
    return result.value;
  }

  function slotsOf(weddingId) {
    return store.find('slots', (s) => s.weddingId === weddingId).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
  }

  function guestsOf(weddingId) {
    return store.find('guests', (g) => g.weddingId === weddingId);
  }

  function publicWedding(wedding, member) {
    const out = { ...wedding, myPermission: member.permission, myRole: member.role };
    if (member.permission === 'viewer') {
      out.totalBudget = null; // viewers don't see money
      out.budgetHidden = true;
    }
    out.guestCount = guestsOf(wedding.id).length;
    out.slotCount = slotsOf(wedding.id).length;
    return out;
  }

  return {
    // --- weddings -------------------------------------------------------------------------
    listWeddings(user) {
      requireUser(user, 'couple');
      // Demo invitations: an invited email becomes an active member the first time it signs in.
      for (const m of store.find('members', (x) => x.email === user.email && x.status === 'pending')) {
        store.put('members', { ...m, status: 'active', joinedAt: now() });
      }
      return store
        .find('members', (m) => m.email === user.email)
        .map((m) => ({ member: m, wedding: store.get('weddings', m.weddingId) }))
        .filter((x) => x.wedding)
        .map((x) => publicWedding(x.wedding, x.member));
    },

    createWedding(user, body) {
      requireUser(user, 'couple');
      const value = check(validateWedding(body));
      const wedding = { id: newId('wed'), ...value, seatingRules: { together: [], apart: [], tableSize: 10, kidsTable: true }, createdAt: now(), updatedAt: now() };
      store.transaction((tx) => {
        tx.put('weddings', wedding);
        tx.put('members', { id: newId('mem'), weddingId: wedding.id, email: user.email, role: 'partner', permission: 'owner', status: 'active', invitedAt: now() });
      });
      return this.getWedding(user, wedding.id);
    },

    getWedding(user, id) {
      const { wedding, member } = access(user, id);
      return publicWedding(wedding, member);
    },

    updateWedding(user, id, body) {
      const { wedding } = access(user, id, 'editor');
      if (!isObject(body)) throw new HttpError(400, 'Send an object.');
      const value = check(validateWedding({ ...wedding, ...body }));
      store.put('weddings', { ...wedding, ...value, updatedAt: now() });
      return this.getWedding(user, id);
    },

    deleteWedding(user, id) {
      access(user, id, 'owner');
      store.transaction((tx) => {
        tx.del('weddings', id);
        for (const coll of ['members', 'slots', 'households', 'guests', 'seatings']) {
          for (const doc of store.find(coll, (d) => d.weddingId === id)) tx.del(coll, doc.id);
        }
      });
      return { deleted: id };
    },

    // --- slots ----------------------------------------------------------------------------
    listSlots(user, id) {
      access(user, id);
      return slotsOf(id);
    },

    createSlot(user, id, body) {
      access(user, id, 'editor');
      const value = check(validateSlot(body));
      return store.put('slots', { id: newId('slot'), weddingId: id, ...value, createdAt: now() });
    },

    updateSlot(user, id, slotId, body) {
      access(user, id, 'editor');
      const slot = store.get('slots', slotId);
      if (!slot || slot.weddingId !== id) throw new HttpError(404, 'Slot not found.');
      if (!isObject(body)) throw new HttpError(400, 'Send an object.');
      const value = check(validateSlot({ ...slot, ...body }));
      return store.put('slots', { ...slot, ...value });
    },

    deleteSlot(user, id, slotId) {
      access(user, id, 'editor');
      const slot = store.get('slots', slotId);
      if (!slot || slot.weddingId !== id) throw new HttpError(404, 'Slot not found.');
      store.del('slots', slotId);
      return { deleted: slotId };
    },

    // --- guests ---------------------------------------------------------------------------
    listHouseholds(user, id) {
      access(user, id);
      const guests = guestsOf(id);
      return store
        .find('households', (h) => h.weddingId === id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((h) => ({ ...h, guests: guests.filter((g) => g.household === h.id) }));
    },

    createHousehold(user, id, body) {
      access(user, id, 'editor');
      const value = check(validateHousehold(body));
      const household = { id: newId('hh'), weddingId: id, name: value.name, side: value.side, createdAt: now() };
      const guests = value.guests.map((g) => ({ id: newId('gst'), weddingId: id, household: household.id, side: value.side, ...g }));
      store.transaction((tx) => {
        tx.put('households', household);
        for (const g of guests) tx.put('guests', g);
      });
      return { ...household, guests };
    },

    deleteHousehold(user, id, householdId) {
      const { wedding } = access(user, id, 'editor');
      const household = store.get('households', householdId);
      if (!household || household.weddingId !== id) throw new HttpError(404, 'Household not found.');
      const gone = new Set(guestsOf(id).filter((g) => g.household === householdId).map((g) => g.id));
      const keep = (pairs) => pairs.filter(([a, b]) => !gone.has(a) && !gone.has(b));
      store.transaction((tx) => {
        tx.del('households', householdId);
        for (const gid of gone) tx.del('guests', gid);
        const rules = wedding.seatingRules;
        tx.put('weddings', { ...wedding, seatingRules: { ...rules, together: keep(rules.together), apart: keep(rules.apart) }, updatedAt: now() });
      });
      return { deleted: householdId };
    },

    // --- planner --------------------------------------------------------------------------
    plan(user, id) {
      const { wedding, member } = access(user, id);
      const plan = computePlan({ ...wedding, guestCount: guestsOf(id).length }, slotsOf(id));
      if (member.permission === 'viewer') {
        plan.budget = null;
        if (plan.music) plan.music = { choice: plan.music.choice, reason: plan.music.reason };
        plan.warnings = plan.warnings.filter((w) => w.code !== 'catering_low' && w.code !== 'no_budget');
      }
      return plan;
    },

    // --- seating --------------------------------------------------------------------------
    updateSeatingRules(user, id, body) {
      const { wedding } = access(user, id, 'editor');
      if (!isObject(body)) throw new HttpError(400, 'Send an object.');
      const ids = new Set(guestsOf(id).map((g) => g.id));
      const pairs = (list, field) => {
        if (list === undefined) return wedding.seatingRules[field];
        if (!Array.isArray(list) || list.length > 5000) throw new HttpError(422, `${field} must be a list of pairs.`);
        for (const p of list) {
          if (!Array.isArray(p) || p.length !== 2 || p[0] === p[1] || !ids.has(p[0]) || !ids.has(p[1])) throw new HttpError(422, `${field}: unknown guest or bad pair.`);
        }
        return list.map(([a, b]) => [a, b]);
      };
      const tableSize = body.tableSize === undefined ? wedding.seatingRules.tableSize : body.tableSize;
      if (!Number.isInteger(tableSize) || tableSize < 4 || tableSize > 16) throw new HttpError(422, 'Table size must be 4-16.');
      const rules = {
        together: pairs(body.together, 'together'),
        apart: pairs(body.apart, 'apart'),
        tableSize,
        kidsTable: body.kidsTable === undefined ? wedding.seatingRules.kidsTable : body.kidsTable === true,
      };
      store.put('weddings', { ...wedding, seatingRules: rules, updatedAt: now() });
      return rules;
    },

    seatingProblem(user, id) {
      const { wedding } = access(user, id);
      const guests = guestsOf(id);
      const rules = wedding.seatingRules;
      const children = guests.filter((g) => g.ageGroup === 'child').length;
      const kidsSeats = rules.kidsTable && children >= 6 ? Math.min(12, children) : 0;
      return {
        tables: suggestTables(guests.length, rules.tableSize, kidsSeats),
        guests: guests.map(({ id: gid, household, ageGroup, language, side }) => ({ id: gid, household, ageGroup, language, side })),
        together: rules.together,
        apart: rules.apart,
      };
    },

    runSeating(user, id) {
      access(user, id, 'editor');
      const problem = this.seatingProblem(user, id);
      const errors = validateProblem(problem);
      if (errors.length) throw new HttpError(422, 'The seating rules are not valid.', { problem: errors.slice(0, 5).join('; ') });
      const t0 = performance.now();
      const assignment = greedySeating(problem);
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      const score = scoreSeating(problem, assignment);
      const seating = { id: `seat_${id}`, weddingId: id, solver: 'greedy', assignment, score, ms, tables: problem.tables, createdAt: now() };
      store.put('seatings', seating);
      return this.getSeating(user, id);
    },

    getSeating(user, id) {
      access(user, id);
      const seating = store.get('seatings', `seat_${id}`);
      if (!seating) return null;
      const guests = new Map(guestsOf(id).map((g) => [g.id, g]));
      const tables = seating.tables.map((t) => ({
        ...t,
        guests: Object.entries(seating.assignment)
          .filter(([gid, tid]) => tid === t.id && guests.has(gid))
          .map(([gid]) => guests.get(gid)),
      }));
      const unseated = Object.entries(seating.assignment).filter(([, tid]) => tid === null).map(([gid]) => guests.get(gid)).filter(Boolean);
      const stale = guests.size !== Object.keys(seating.assignment).length || [...guests.keys()].some((gid) => !(gid in seating.assignment));
      return { solver: seating.solver, score: seating.score, ms: seating.ms, createdAt: seating.createdAt, tables, unseated, stale };
    },

    // --- members --------------------------------------------------------------------------
    listMembers(user, id) {
      access(user, id);
      return store.find('members', (m) => m.weddingId === id).sort((a, b) => RANK[b.permission] - RANK[a.permission] || a.email.localeCompare(b.email));
    },

    addMember(user, id, body) {
      access(user, id, 'owner');
      const value = check(validateMember(body));
      if (store.find('members', (m) => m.weddingId === id && m.email === value.email).length) {
        throw new HttpError(409, 'This email is already a member.', { email: 'Already a member.' });
      }
      return store.put('members', { id: newId('mem'), weddingId: id, ...value, status: 'pending', invitedAt: now() });
    },

    updateMember(user, id, memberId, body) {
      access(user, id, 'owner');
      const member = store.get('members', memberId);
      if (!member || member.weddingId !== id) throw new HttpError(404, 'Member not found.');
      if (member.permission === 'owner') throw new HttpError(409, 'The owner cannot be changed here.');
      if (!isObject(body)) throw new HttpError(400, 'Send an object.');
      const value = check(validateMember({ ...member, ...body, email: member.email }));
      return store.put('members', { ...member, role: value.role, permission: value.permission });
    },

    removeMember(user, id, memberId) {
      access(user, id, 'owner');
      const member = store.get('members', memberId);
      if (!member || member.weddingId !== id) throw new HttpError(404, 'Member not found.');
      if (member.permission === 'owner') throw new HttpError(409, 'The owner cannot be removed.');
      store.del('members', memberId);
      return { deleted: memberId };
    },

    // --- vendor billing (simulated) -------------------------------------------------------
    billing(user) {
      requireUser(user, 'vendor');
      const events = store.find('billingEvents', (e) => e.vendorId === user.id);
      const status = planStatus(events, user.id, now());
      return { ...status, tier: status.tier ?? user.tier, events: events.sort((a, b) => a.at.localeCompare(b.at)).slice(-20) };
    },

    billingAction(user, body) {
      requireUser(user, 'vendor');
      if (!isObject(body)) throw new HttpError(400, 'Send an object.');
      const current = this.billing(user);
      const at = now();
      let event;
      if (body.action === 'subscribe') {
        if (current.status === 'active') throw new HttpError(409, 'The plan is already active.');
        event = { type: 'subscribe', tier: user.tier };
      } else if (body.action === 'cancel') {
        if (current.status !== 'active') throw new HttpError(409, 'There is no active plan to cancel.');
        event = { type: 'cancel' };
      } else if (body.action === 'unlock') {
        event = { type: 'unlock', tier: user.tier, leadId: newId('lead') };
      } else {
        throw new HttpError(422, 'Unknown action.', { action: 'subscribe, cancel or unlock.' });
      }
      tierInfo(user.tier);
      store.put('billingEvents', { id: newId('bev'), vendorId: user.id, at, ...event });
      return this.billing(user);
    },
  };
}
