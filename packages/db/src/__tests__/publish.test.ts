import { describe, expect, it } from 'vitest';
import { canonicalJson, nextLessonVersion } from '../queries/publish.js';

describe('canonicalJson — AQ24 checksums', () => {
  it('sorts keys at every depth, so equal content encodes equally', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}',
    );
    expect(canonicalJson({ x: 1, y: 2 })).toBe(canonicalJson({ y: 2, x: 1 }));
  });

  it('drops undefined fields, as JSON does, and keeps array order', () => {
    expect(canonicalJson({ a: undefined, b: [3, 1, 2] })).toBe('{"b":[3,1,2]}');
  });
});

describe('nextLessonVersion — AQ24', () => {
  it('starts at 1 for a lesson never published and never played', () => {
    expect(nextLessonVersion(null, 1, false)).toBe(1);
  });

  it('moves past the newest snapshot', () => {
    expect(nextLessonVersion(3, 3, true)).toBe(4);
    expect(nextLessonVersion(3, 1, false)).toBe(4);
  });

  it('never relabels sessions already recorded at a version with no snapshot', () => {
    // A lesson live before publishing existed: learners played "version 1".
    expect(nextLessonVersion(null, 1, true)).toBe(2);
  });
});

describe('canonicalJson — key order never changes the bytes (P96 pack identity)', () => {
  // A small seeded generator instead of a new dependency: deterministic, so a failure
  // reproduces, and wide enough to reach nested objects inside arrays.
  // mulberry32: well mixed from the first draw even for small seeds (a plain LCG's
  // first value barely moves between seeds 1 and 500).
  function rng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  }
  function value(r: () => number, depth: number): unknown {
    // Objects twice as likely at the top, so most cases have keys to reorder.
    const pick = Math.floor(r() * (depth > 2 ? 4 : 7));
    if (pick === 0) return Math.floor(r() * 1000) - 500;
    if (pick === 1) return `s${Math.floor(r() * 50)}`;
    if (pick === 2) return r() < 0.5 ? null : r() < 0.5;
    if (pick === 3) return 'বাংলা "quoted" \\ text';
    if (pick === 4) return Array.from({ length: Math.floor(r() * 4) }, () => value(r, depth + 1));
    const obj: Record<string, unknown> = {};
    for (let i = Math.floor(r() * 5); i > 0; i--)
      obj[`k${Math.floor(r() * 20)}`] = value(r, depth + 1);
    return obj;
  }
  /** The same content with every object's keys inserted in a shuffled order. */
  function reorder(v: unknown, r: () => number): unknown {
    if (Array.isArray(v)) return v.map((x) => reorder(x, r));
    if (v !== null && typeof v === 'object') {
      const entries = Object.entries(v);
      for (let i = entries.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [entries[i], entries[j]] = [
          entries[j] as [string, unknown],
          entries[i] as [string, unknown],
        ];
      }
      return Object.fromEntries(entries.map(([k, x]) => [k, reorder(x, r)]));
    }
    return v;
  }

  it('holds for 500 generated values, and the output is valid JSON of the same content', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const r = rng(seed);
      const v = value(r, 0);
      const out = canonicalJson(v);
      expect(canonicalJson(reorder(v, r))).toBe(out);
      expect(JSON.parse(out)).toEqual(v);
      expect(out).not.toMatch(/\n/);
    }
  });
});
