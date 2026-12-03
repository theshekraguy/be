import { createHash } from 'node:crypto';
import { CONTENT_ID_NAMESPACE } from './constants.js';

/**
 * Determinism for `07-generate-ex` (`09 §5`: "SEEDED — same input ⇒ same output").
 * Every random choice draws from a generator seeded by a stable key (the item's slug),
 * never `Math.random`, so a rerun and a support lookup see the same item.
 */

export type Rng = () => number;

/** mulberry32, seeded from the first 32 bits of SHA-256 of the key. Values in [0, 1). */
export function seededRng(key: string): Rng {
  let state = createHash('sha256').update(key).digest().readUInt32BE(0);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates on a copy. */
export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

/** A name-based UUID (RFC 9562 version 5) in `CONTENT_ID_NAMESPACE`. */
export function contentUuid(name: string): string {
  return uuidV5(CONTENT_ID_NAMESPACE, name);
}

/** RFC 9562 §5.5: SHA-1 of namespace bytes + name, version 5, variant 10. */
export function uuidV5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const hash = createHash('sha1').update(ns).update(name, 'utf8').digest();
  const b = hash.subarray(0, 16);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x50;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = b.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Whether an item falls in a spot-check sample (`09 §5.2`): a hash of the slug mapped to
 * [0, 1) and compared with the rate, so the sample is stable across reruns.
 */
export function inSample(slug: string, rate: number): boolean {
  if (rate >= 1) return true;
  return seededRng(`spot:${slug}`)() < rate;
}
