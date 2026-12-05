import { describe, expect, it } from 'vitest';
import {
  ADMIN_WORDS_MAX_LIMIT,
  ADMIN_WORD_LIMITS,
  AdminContentKind,
  AdminWordDetail,
  AdminWordLiveGap,
  PROBLEM_STATUS,
  Problem,
  AdminWordQueueQuery,
  AdminWordReviewResponse,
  ApproveAdminWordRequest,
  RejectAdminWordRequest,
  UpdateAdminWordRequest,
  AuditListResponse,
  AuditQuery,
  ContentQualityListResponse,
  ContentQualityQuery,
  SetContentStatusRequest,
  SetContentStatusResponse,
} from '../index.js';

const ID = '01932000-0000-7000-8000-000000000001';

describe('admin audit contract (AQ21)', () => {
  it('defaults the page size to 50 and caps it at 100', () => {
    expect(AuditQuery.parse({}).limit).toBe(50);
    expect(AuditQuery.parse({ limit: '100' }).limit).toBe(100);
    expect(AuditQuery.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('accepts exact filters and refuses a non-UUID actor or entity', () => {
    expect(
      AuditQuery.parse({ actorId: ID, action: 'admin.login', entityType: 'lesson' }),
    ).toMatchObject({ actorId: ID, action: 'admin.login' });
    expect(AuditQuery.safeParse({ actorId: 'nope' }).success).toBe(false);
    expect(AuditQuery.safeParse({ entityId: 'nope' }).success).toBe(false);
  });

  it('carries a system row with no actor, entity or IP', () => {
    const page = AuditListResponse.parse({
      data: [
        {
          id: ID,
          at: '2026-11-19T06:00:00.000Z',
          actorId: null,
          action: 'admin.login_failed',
          entityType: null,
          entityId: null,
          before: null,
          after: { reason: 'credentials' },
          ip: null,
        },
      ],
      nextCursor: null,
    });
    expect(page.data[0]?.actorId).toBeNull();
  });
});

describe('admin content status contract (AQ22)', () => {
  it('knows the three kinds and the four statuses', () => {
    expect(AdminContentKind.options).toEqual(['unit', 'lesson', 'word']);
    expect(SetContentStatusRequest.parse({ from: 'in_review', to: 'live' })).toEqual({
      from: 'in_review',
      to: 'live',
    });
    expect(SetContentStatusRequest.safeParse({ from: 'draft', to: 'retired' }).success).toBe(false);
  });

  it('returns the item with its new status', () => {
    expect(
      SetContentStatusResponse.parse({
        kind: 'word',
        id: ID,
        status: 'live',
        publishedVersion: null,
      }),
    ).toEqual({ kind: 'word', id: ID, status: 'live', publishedVersion: null });
    // AQ24: a lesson going live reports the version it was frozen as.
    expect(
      SetContentStatusResponse.parse({
        kind: 'lesson',
        id: ID,
        status: 'live',
        publishedVersion: 3,
      }).publishedVersion,
    ).toBe(3);
    expect(
      SetContentStatusResponse.safeParse({
        kind: 'lesson',
        id: ID,
        status: 'live',
        publishedVersion: 0,
      }).success,
    ).toBe(false);
    expect(
      SetContentStatusResponse.safeParse({ kind: 'exam', id: ID, status: 'live' }).success,
    ).toBe(false);
  });
});

describe('admin content quality contract (T-072a)', () => {
  it('defaults the page to 50 and accepts one flag', () => {
    expect(ContentQualityQuery.parse({}).limit).toBe(50);
    expect(ContentQualityQuery.parse({ flag: 'too_hard', limit: '1' })).toMatchObject({
      flag: 'too_hard',
      limit: 1,
    });
    expect(ContentQualityQuery.safeParse({ flag: 'abandoned' }).success).toBe(false);
    expect(ContentQualityQuery.safeParse({ limit: '0' }).success).toBe(false);
    expect(ContentQualityQuery.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('carries a flagged exercise, including a null lesson and a null rate', () => {
    const page = ContentQualityListResponse.parse({
      data: [
        {
          exerciseId: ID,
          lessonId: null,
          type: 'mcq_text',
          attempts: 50,
          correctRate: null,
          medianElapsedMs: null,
          irtDiscrimination: 0.1,
          flags: ['non_discriminating'],
        },
      ],
      nextCursor: null,
    });
    expect(page.data[0]?.flags).toEqual(['non_discriminating']);
    expect(ContentQualityListResponse.safeParse({ data: [], nextCursor: null }).success).toBe(true);
    expect(
      ContentQualityListResponse.safeParse({
        data: [
          {
            exerciseId: ID,
            lessonId: ID,
            type: 'not_a_type',
            attempts: 50,
            correctRate: 0.1,
            medianElapsedMs: null,
            irtDiscrimination: null,
            flags: ['too_hard'],
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});

describe('admin word editor contract (T-071, AQ33)', () => {
  const AT = '2026-12-04T06:00:00.000Z';

  it('queues in_review by default and caps the page', () => {
    expect(AdminWordQueueQuery.parse({})).toMatchObject({ status: 'in_review', limit: 20 });
    expect(AdminWordQueueQuery.parse({ status: 'draft', limit: '5' }).limit).toBe(5);
    expect(AdminWordQueueQuery.safeParse({ limit: ADMIN_WORDS_MAX_LIMIT + 1 }).success).toBe(false);
    expect(AdminWordQueueQuery.safeParse({ status: 'retired' }).success).toBe(false);
  });

  it('reads a word with its senses, Bangla texts, candidates and last review', () => {
    const word = AdminWordDetail.parse({
      id: ID,
      lemma: 'reluctant',
      pos: ['adj'],
      cefr: 'B2',
      band: 'medium',
      frequencyRank: 4211,
      ipaGb: '/rɪˈlʌktənt/',
      ipaUs: null,
      syllabification: 're·luc·tant',
      audioGbId: null,
      audioUsId: null,
      wordFamily: ['reluctance (n)'],
      status: 'in_review',
      updatedAt: AT,
      senses: [
        {
          id: ID,
          ordinal: 1,
          pos: 'adj',
          defSimpleEn: 'not wanting to do something',
          glossBn: 'অনিচ্ছুক',
          glossBn2: 'রাজি নয়',
          bdErrorNote: null,
          register: 'neutral',
          collocations: ['reluctant to admit'],
          synonyms: [],
          antonyms: [],
          status: 'draft',
          examples: [
            {
              id: ID,
              ordinal: 1,
              textEn: 'She was reluctant to speak.',
              textBn: null,
              audioId: null,
              status: 'draft',
            },
          ],
          mnemonics: [
            {
              id: ID,
              technique: 'sound_alike',
              body: 'রিল্যাক্স করতে চায়',
              bridge: null,
              status: 'draft',
              reviewedBy: null,
              reviewedAt: null,
            },
          ],
        },
      ],
      packs: [{ id: ID, slug: 'medium-core', packType: 'frequency', status: 'live' }],
      lastReview: { decision: 'reject', at: AT, by: ID, note: 'gloss is literary' },
    });
    expect(word.senses[0]?.mnemonics[0]?.technique).toBe('sound_alike');
    expect(AdminWordDetail.safeParse({ ...word, status: 'retired' }).success).toBe(false);
  });

  it('accepts a partial edit and refuses an empty one or a blank Bangla text', () => {
    expect(
      UpdateAdminWordRequest.parse({
        expectedUpdatedAt: AT,
        senses: [{ id: ID, glossBn: ' অনিচ্ছুক ' }],
      }).senses?.[0]?.glossBn,
    ).toBe('অনিচ্ছুক');
    expect(UpdateAdminWordRequest.parse({ expectedUpdatedAt: AT, cefr: null }).cefr).toBeNull();
    expect(UpdateAdminWordRequest.safeParse({ expectedUpdatedAt: AT }).success).toBe(false);
    expect(UpdateAdminWordRequest.safeParse({ expectedUpdatedAt: AT, senses: [] }).success).toBe(
      false,
    );
    expect(
      UpdateAdminWordRequest.safeParse({
        expectedUpdatedAt: AT,
        examples: [{ id: ID, textBn: ' ' }],
      }).success,
    ).toBe(false);
    expect(UpdateAdminWordRequest.safeParse({ cefr: 'B1' }).success).toBe(false);
  });

  it('takes a second gloss and a BD-error note per sense, trimmed, never blank (DBQ12 (c), (d))', () => {
    const req = UpdateAdminWordRequest.parse({
      expectedUpdatedAt: AT,
      senses: [{ id: ID, glossBn2: ' রাজি নয় ', bdErrorNote: ' ভুল হয়। ' }],
    });
    expect(req.senses?.[0]).toEqual({ id: ID, glossBn2: 'রাজি নয়', bdErrorNote: 'ভুল হয়।' });
    for (const blank of [{ glossBn2: ' ' }, { bdErrorNote: '' }]) {
      expect(
        UpdateAdminWordRequest.safeParse({ expectedUpdatedAt: AT, senses: [{ id: ID, ...blank }] })
          .success,
      ).toBe(false);
    }
    expect(
      UpdateAdminWordRequest.safeParse({
        expectedUpdatedAt: AT,
        senses: [{ id: ID, bdErrorNote: 'x'.repeat(ADMIN_WORD_LIMITS.bdErrorNote + 1) }],
      }).success,
    ).toBe(false);
  });

  it('replaces the word family as a trimmed list, and an empty list empties it (CSQ15)', () => {
    expect(
      UpdateAdminWordRequest.parse({ expectedUpdatedAt: AT, wordFamily: [' reluctance (n) '] })
        .wordFamily,
    ).toEqual(['reluctance (n)']);
    expect(
      UpdateAdminWordRequest.parse({ expectedUpdatedAt: AT, wordFamily: [] }).wordFamily,
    ).toEqual([]);
    expect(
      UpdateAdminWordRequest.safeParse({ expectedUpdatedAt: AT, wordFamily: [' '] }).success,
    ).toBe(false);
    expect(
      UpdateAdminWordRequest.safeParse({
        expectedUpdatedAt: AT,
        wordFamily: Array.from({ length: ADMIN_WORD_LIMITS.family + 1 }, (_, i) => `f${i}`),
      }).success,
    ).toBe(false);
  });

  it('names every NQ5 gap code, and WORD_NOT_READY is a 422 with fields', () => {
    expect(AdminWordLiveGap.options).toContain('too_few_glosses');
    expect(AdminWordLiveGap.safeParse('missing_mnemonic').success).toBe(false);
    expect(PROBLEM_STATUS.WORD_NOT_READY).toBe(422);
    expect(
      Problem.parse({
        type: 't',
        title: 'WORD_NOT_READY',
        status: 422,
        code: 'WORD_NOT_READY',
        fields: [{ path: 'ipaUs', code: 'ipa_missing' }],
        traceId: 'x',
      }).fields,
    ).toEqual([{ path: 'ipaUs', code: 'ipa_missing' }]);
  });

  it('approves with optional picks and note; a rejection needs a reason', () => {
    expect(ApproveAdminWordRequest.parse({ expectedUpdatedAt: AT })).toEqual({
      expectedUpdatedAt: AT,
      mnemonicIds: [],
    });
    expect(RejectAdminWordRequest.safeParse({ expectedUpdatedAt: AT }).success).toBe(false);
    expect(RejectAdminWordRequest.safeParse({ expectedUpdatedAt: AT, note: '  ' }).success).toBe(
      false,
    );
    expect(
      AdminWordReviewResponse.parse({
        id: ID,
        status: 'draft',
        updatedAt: AT,
        review: { decision: 'reject', at: AT, by: ID, note: 'no' },
      }).status,
    ).toBe('draft');
  });
});
