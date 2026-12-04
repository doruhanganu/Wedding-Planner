// Seeded pseudo-random numbers. The same seed gives the same data on every machine, so every
// generated dataset, benchmark and test can be rebuilt exactly.

/** mulberry32: small, fast, good enough for synthetic data. Returns a function giving [0, 1). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Derives an independent seed for a sub-stream, so adding one stream doesn't shift the others. */
export function subSeed(seed, label) {
  let h = (seed >>> 0) ^ 0x9e3779b9;
  for (let i = 0; i < label.length; i++) h = Math.imul(h ^ label.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

export function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

export function intBetween(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

/** Picks from [[value, weight], ...]. */
export function weighted(rand, pairs) {
  let total = 0;
  for (const [, w] of pairs) total += w;
  let r = rand() * total;
  for (const [value, w] of pairs) {
    r -= w;
    if (r < 0) return value;
  }
  return pairs[pairs.length - 1][0];
}

/** k distinct items from list (k <= list.length). */
export function sample(rand, list, k) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, k);
}
