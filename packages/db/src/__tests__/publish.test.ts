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
