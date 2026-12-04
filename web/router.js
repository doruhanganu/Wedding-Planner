// Hash router: "#/wedding/wed_x/plan?x=1" -> { path: "/wedding/wed_x/plan", params: { x: "1" }, parts: ["wedding", "wed_x", "plan"] }

export function parseHash(hash) {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const [pathPart, query = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const params = Object.fromEntries(new URLSearchParams(query));
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { path, params, parts };
}

export function href(path, params = {}) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const qs = new URLSearchParams(clean).toString();
  return `#${path}${qs ? `?${qs}` : ''}`;
}

export function go(path, params) {
  location.hash = href(path, params);
}
