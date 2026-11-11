/**
 * Deterministic randomness. The engine takes a seed, never `Math.random()`.
 *
 * `07 §12.1` needs a tournament draw that is reproducible from `(seed, thetaBasis)`
 * and identical for every player — `11 §8.2` makes that a required property test.
 * `Math.random()` cannot give that, and neither can anything the two runtimes
 * implement differently.
 *
 * mulberry32: 32-bit state, uniform, fast, and identical on every JS engine because
 * every operation is a defined 32-bit integer op. The quality is adequate for
 * shuffling an item pool; it is not a CSPRNG and must not be used for a join code or
 * a token (those are `gen_random_bytes` in `packages/db`).
 */
export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
}

/** FNV-1a, so a string seed (a tournament id) becomes a 32-bit integer the same way
 *  everywhere. `ts-fsrs` uses the same pairing for its fuzz, which is not a
 *  coincidence — it is the standard choice for exactly this job. */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number | string): Rng {
  let state = (typeof seed === 'string' ? hashSeed(seed) : seed >>> 0) || 0x9e3779b9;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    nextInt: (maxExclusive: number): number => {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
        throw new RangeError(`nextInt needs a positive integer bound, got ${maxExclusive}`);
      }
      return Math.floor(next() * maxExclusive);
    },
  };
}

/**
 * Fisher–Yates, out of place. Deterministic for a given `rng`, so the same seed
 * produces the same order on the server and on the device.
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const a = out[i] as T;
    const b = out[j] as T;
    out[i] = b;
    out[j] = a;
  }
  return out;
}
