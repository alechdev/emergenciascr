export type Rng = () => number;

/** Deterministic 32-bit PRNG (mulberry32). */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Stable seed from a list of numbers, so a row can be regenerated from its id. */
export function seedFrom(values: readonly number[]): number {
  let hash = 2_166_136_261;
  for (const value of values) {
    hash ^= value;
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function chance(rng: Rng, probability: number): boolean {
  return rng() < probability;
}

export function randomBetween(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

/** Log-normal sample with the given median and shape (sigma in log space). */
export function logNormal(rng: Rng, median: number, sigma: number): number {
  return median * Math.exp(sigma * normal(rng));
}

function normal(rng: Rng): number {
  const u = Math.max(rng(), Number.EPSILON);
  const v = Math.max(rng(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function pickWeighted<T>(
  rng: Rng,
  items: readonly T[],
  weight: (item: T) => number
): T | null {
  if (items.length === 0) return null;
  const total = items.reduce((sum, item) => sum + Math.max(0, weight(item)), 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)] ?? null;

  let target = rng() * total;
  for (const item of items) {
    target -= Math.max(0, weight(item));
    if (target <= 0) return item;
  }
  return items[items.length - 1] ?? null;
}

export function pickManyWeighted<T>(
  rng: Rng,
  items: readonly T[],
  count: number,
  weight: (item: T) => number
): T[] {
  const remaining = [...items];
  const picked: T[] = [];
  while (picked.length < count && remaining.length > 0) {
    const item = pickWeighted(rng, remaining, weight);
    if (!item) break;
    picked.push(item);
    remaining.splice(remaining.indexOf(item), 1);
  }
  return picked;
}
