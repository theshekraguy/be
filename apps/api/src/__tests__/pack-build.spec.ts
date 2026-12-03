import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { UnitPackRows } from '@boro/db';
import { LessonPackContent, Uuid } from '@boro/schemas';
import { buildPack, packIdFromDigest, sha256Hex } from '../modules/path/pack.js';

/** The pure half of the lesson pack (P96): bytes, hash and id, with no database. */

function rows(over: Partial<UnitPackRows> = {}): UnitPackRows {
  const lessonId = '01932000-0000-7000-8000-0000000000a1';
  const itemId = '01932000-0000-7000-8000-0000000000b1';
  return {
    unitId: '01932000-0000-7000-8000-0000000000c1',
    snapshotCount: 3,
    titles: new Map([[lessonId, { bn: 'পাঠ', en: 'Lesson' }]]),
    lessons: [
      {
        lessonId,
        ordinal: 1,
        kind: 'lesson',
        lessonVersionId: '01932000-0000-7000-8000-0000000000d1',
        version: 2,
        payload: {
          lesson: { id: lessonId },
          words: [],
          exercises: [
            {
              id: itemId,
              type: 'mcq_text',
              ordinal: 1,
              payload: {
                skillKey: 'vocabulary',
                prompt: { bn: 'প্রশ্ন', en: 'Question' },
                options: [
                  { id: 'a', text: 'right' },
                  { id: 'b', text: 'wrong' },
                  { id: 'c', text: 'also wrong' },
                ],
              },
              answerKey: { exerciseId: itemId, type: 'mcq_text', correct: 'a', alternates: [] },
              wordId: null,
              senseId: null,
              skillId: null,
            },
          ],
        },
      },
    ],
    ...over,
  };
}

describe('packIdFromDigest', () => {
  it('is a valid UUID, stable for a digest and different for different content', () => {
    const a = packIdFromDigest(sha256Hex('a'));
    expect(Uuid.safeParse(a).success).toBe(true);
    expect(a[14]).toBe('5');
    expect(['8', '9', 'a', 'b']).toContain(a[19]);
    expect(packIdFromDigest(sha256Hex('a'))).toBe(a);
    expect(packIdFromDigest(sha256Hex('b'))).not.toBe(a);
    for (let i = 0; i < 200; i++) {
      expect(Uuid.safeParse(packIdFromDigest(sha256Hex(randomUUID()))).success).toBe(true);
    }
  });

  it('refuses something that is not a digest', () => {
    expect(() => packIdFromDigest('xyz')).toThrow();
  });
});

describe('buildPack', () => {
  it('serves bytes whose SHA-256 is the declared hash and which parse as the contract', () => {
    const pack = buildPack(rows());
    expect(pack).not.toBeNull();
    if (pack === null) return;
    expect(sha256Hex(pack.body)).toBe(pack.sha256);
    expect(pack.sizeBytes).toBe(Buffer.byteLength(pack.body, 'utf8'));
    const content = LessonPackContent.parse(JSON.parse(pack.body));
    expect(content.packId).toBe(pack.packId);
    expect(content.version).toBe(3);
    expect(content.lessons[0]?.title).toEqual({ bn: 'পাঠ', en: 'Lesson' });
    expect(content.lessons[0]?.items[0]?.answerKey.correct).toBe('a');
    expect(pack.lessonIds).toEqual(['01932000-0000-7000-8000-0000000000a1']);
  });

  it('is byte-identical for the same content, and moves with any change', () => {
    const a = buildPack(rows());
    expect(buildPack(rows())?.body).toBe(a?.body);
    const b = buildPack(rows({ snapshotCount: 4 }));
    expect(b?.sha256).not.toBe(a?.sha256);
    expect(b?.packId).not.toBe(a?.packId);
  });

  it('shows a title only when both languages exist (I1)', () => {
    const r = rows();
    const only = buildPack({
      ...r,
      titles: new Map([[r.lessons[0]?.lessonId ?? '', { bn: 'পাঠ' }]]),
    });
    expect(JSON.parse(only?.body ?? '{}').lessons[0].title).toBeNull();
  });

  it('is null for a unit with no published live lesson', () => {
    expect(buildPack(rows({ lessons: [] }))).toBeNull();
  });
});
