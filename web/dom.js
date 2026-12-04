// Safe DOM builder. Text always goes through textContent; there is no way to inject raw HTML.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else if (key === 'checked') el.checked = Boolean(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

export function options(list, selected, placeholder) {
  const out = placeholder ? [h('option', { value: '' }, placeholder)] : [];
  for (const o of list) out.push(h('option', { value: o.value, selected: o.value === selected ? 'selected' : null }, o.label));
  return out;
}

export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

/** Shows field errors from a 422 response next to the matching [data-field] elements. */
export function showErrors(form, details = {}) {
  for (const el of form.querySelectorAll('.error')) el.remove();
  for (const [field, message] of Object.entries(details)) {
    const target = form.querySelector(`[data-field="${field}"]`);
    if (target) target.append(h('div', { class: 'error' }, message));
  }
}
