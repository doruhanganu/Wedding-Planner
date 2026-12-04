// Input validation shared by the browser (to show errors early) and the server (the real check).
// Each validator returns { value, errors }: `value` is the cleaned input, `errors` maps a field to
// a message. Unknown fields are dropped.

import { SLOT_TYPES, STYLES, DATE_STATUS, SEASONS, DRINK_MODES, REGIONS, BUDGET_CATEGORIES, MEMBER_ROLES, AGE_GROUPS, LANGUAGES, SIDES } from './config.js';

const values = (list) => list.map((x) => (typeof x === 'string' ? x : x.value));

function text(input, field, errors, { min = 0, max = 200, required = false } = {}) {
  const raw = input[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) errors[field] = 'Required.';
    return '';
  }
  if (typeof raw !== 'string') {
    errors[field] = 'Must be text.';
    return '';
  }
  const v = raw.trim().replace(/\s+/g, ' ');
  if (v.length < min) errors[field] = `At least ${min} characters.`;
  if (v.length > max) errors[field] = `At most ${max} characters.`;
  return v;
}

function int(input, field, errors, { min, max, required = false }) {
  const raw = input[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) errors[field] = 'Required.';
    return null;
  }
  const n = typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw) : raw;
  if (!Number.isInteger(n) || n < min || n > max) {
    errors[field] = `A whole number from ${min} to ${max}.`;
    return null;
  }
  return n;
}

function oneOf(input, field, list, errors, { required = false, fallback = null } = {}) {
  const raw = input[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) errors[field] = 'Required.';
    return fallback;
  }
  if (!list.includes(raw)) {
    errors[field] = 'Not a valid choice.';
    return fallback;
  }
  return raw;
}

function bool(input, field) {
  return input[field] === true || input[field] === 'true' || input[field] === 'on';
}

function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isObject(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

export function validateWedding(input) {
  const errors = {};
  if (!isObject(input)) return { value: null, errors: { _: 'Send an object.' } };
  const value = {
    name: text(input, 'name', errors, { min: 3, max: 120, required: true }),
    region: oneOf(input, 'region', values(REGIONS), errors, { required: true }),
    style: oneOf(input, 'style', values(STYLES), errors, { fallback: 'classic' }),
    dateStatus: oneOf(input, 'dateStatus', DATE_STATUS, errors, { fallback: 'undecided' }),
    weddingDate: null,
    estimatedSeason: null,
    estimatedYear: null,
    totalBudget: int(input, 'totalBudget', errors, { min: 0, max: 5_000_000 }),
    drinkMode: oneOf(input, 'drinkMode', values(DRINK_MODES), errors, { fallback: 'quantities' }),
    budgetPriorities: [],
  };
  if (value.dateStatus === 'set') {
    if (!isDate(input.weddingDate)) errors.weddingDate = 'A date as YYYY-MM-DD.';
    else value.weddingDate = input.weddingDate;
  } else if (value.dateStatus === 'estimated') {
    value.estimatedSeason = oneOf(input, 'estimatedSeason', SEASONS, errors, { required: true });
    value.estimatedYear = int(input, 'estimatedYear', errors, { min: 2020, max: 2100, required: true });
  }
  if (input.budgetPriorities !== undefined) {
    const cats = values(BUDGET_CATEGORIES);
    const list = input.budgetPriorities;
    if (!Array.isArray(list) || list.some((c) => !cats.includes(c)) || new Set(list).size !== list.length) {
      errors.budgetPriorities = 'A list of distinct budget categories.';
    } else value.budgetPriorities = list;
  }
  return { value, errors };
}

export function validateSlot(input) {
  const errors = {};
  if (!isObject(input)) return { value: null, errors: { _: 'Send an object.' } };
  const value = {
    type: oneOf(input, 'type', values(SLOT_TYPES), errors, { required: true }),
    title: text(input, 'title', errors, { max: 80 }),
    start: null,
    durationMinutes: int(input, 'durationMinutes', errors, { min: 0, max: 1440 }),
    locationName: text(input, 'locationName', errors, { max: 120 }),
    adults: int(input, 'adults', errors, { min: 0, max: 5000, required: true }),
    children: int(input, 'children', errors, { min: 0, max: 5000 }) ?? 0,
    servesAlcohol: bool(input, 'servesAlcohol'),
    fullMeal: bool(input, 'fullMeal'),
    order: int(input, 'order', errors, { min: 0, max: 100 }) ?? 0,
  };
  if (input.start !== undefined && input.start !== null && input.start !== '') {
    if (typeof input.start !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.start) || !isDate(input.start.slice(0, 10))) {
      errors.start = 'Local date and time as YYYY-MM-DDTHH:MM.';
    } else value.start = input.start;
  }
  if (!value.title && value.type) value.title = SLOT_TYPES.find((s) => s.value === value.type).label;
  return { value, errors };
}

export function validateHousehold(input) {
  const errors = {};
  if (!isObject(input)) return { value: null, errors: { _: 'Send an object.' } };
  const value = {
    name: text(input, 'name', errors, { min: 2, max: 80, required: true }),
    side: oneOf(input, 'side', SIDES, errors, { fallback: 'both' }),
    guests: [],
  };
  if (!Array.isArray(input.guests) || input.guests.length < 1 || input.guests.length > 12) {
    errors.guests = 'From 1 to 12 guests.';
    return { value, errors };
  }
  input.guests.forEach((g, i) => {
    const e = {};
    if (!isObject(g)) {
      errors[`guests.${i}`] = 'Send an object.';
      return;
    }
    const guest = {
      name: text(g, 'name', e, { min: 2, max: 80, required: true }),
      ageGroup: oneOf(g, 'ageGroup', AGE_GROUPS, e, { fallback: 'adult' }),
      language: oneOf(g, 'language', LANGUAGES, e, { fallback: 'en' }),
    };
    for (const [k, msg] of Object.entries(e)) errors[`guests.${i}.${k}`] = msg;
    value.guests.push(guest);
  });
  return { value, errors };
}

export function validateMember(input) {
  const errors = {};
  if (!isObject(input)) return { value: null, errors: { _: 'Send an object.' } };
  const email = text(input, 'email', errors, { max: 120, required: true }).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) errors.email = 'Not an email address.';
  return {
    value: {
      email,
      role: oneOf(input, 'role', MEMBER_ROLES, errors, { required: true }),
      permission: oneOf(input, 'permission', ['editor', 'viewer'], errors, { required: true }),
    },
    errors,
  };
}

export function hasErrors(errors) {
  return Object.keys(errors).length > 0;
}
