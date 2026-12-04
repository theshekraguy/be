import { describe, expect, it } from 'vitest';
import {
  CaptureMyWordRequest,
  MY_WORD_LIMITS,
  MyWord,
  MyWordLookupRequest,
  MyWordsDeckResponse,
  OutboxOperation,
  PROBLEM_STATUS,
  SyncWordCapturePayload,
} from '../index.js';

const ID = '0192f0e4-7b7a-7c3e-8f00-000000000001';

describe('My Words contract — T-046', () => {
  it('a capture defaults its context sentence to null', () => {
    expect(CaptureMyWordRequest.parse({ text: 'bazaar', source: 'typed' })).toEqual({
      text: 'bazaar',
      source: 'typed',
      contextSentence: null,
    });
  });

  it('accepts only the three v0.1 routes (20 RV-4)', () => {
    for (const source of ['typed', 'paste', 'tap_gloss']) {
      expect(CaptureMyWordRequest.safeParse({ text: 'x', source }).success).toBe(true);
    }
    for (const source of ['share_sheet', 'camera', 'voice', 'import', 'lesson']) {
      expect(CaptureMyWordRequest.safeParse({ text: 'x', source }).success).toBe(false);
    }
  });

  it('bounds the text, the context and a lookup', () => {
    const long = (n: number) => 'a'.repeat(n);
    expect(
      CaptureMyWordRequest.safeParse({ text: long(MY_WORD_LIMITS.textChars + 1), source: 'typed' })
        .success,
    ).toBe(false);
    expect(
      CaptureMyWordRequest.safeParse({
        text: 'a',
        source: 'paste',
        contextSentence: long(MY_WORD_LIMITS.contextChars + 1),
      }).success,
    ).toBe(false);
    expect(
      MyWordLookupRequest.safeParse({ text: long(MY_WORD_LIMITS.lookupChars + 1) }).success,
    ).toBe(false);
    expect(CaptureMyWordRequest.safeParse({ text: '', source: 'typed' }).success).toBe(false);
  });

  it('a pending word carries no content of ours', () => {
    const pending = {
      id: ID,
      text: 'zarf',
      source: 'typed',
      state: 'pending',
      capturedAt: '2026-12-04T09:00:00.000Z',
      word: null,
    };
    expect(MyWord.parse(pending)).toEqual(pending);
  });

  it('word.capture is an outbox operation with the online body', () => {
    expect(OutboxOperation.options).toContain('word.capture');
    expect(
      SyncWordCapturePayload.safeParse({ captureId: ID, body: { text: 'a', source: 'typed' } })
        .success,
    ).toBe(true);
    expect(SyncWordCapturePayload.safeParse({ captureId: 'nope', body: {} }).success).toBe(false);
  });

  it('the deck is the pack deck without the pack', () => {
    const deck = {
      items: [],
      dueTotal: 0,
      newAvailable: 0,
      newCardsAllowedToday: 5,
      nextDueAt: '2026-12-07T05:00:00.000Z',
    };
    expect(MyWordsDeckResponse.parse(deck)).toEqual(deck);
  });

  it('maps its problem codes to statuses', () => {
    expect(PROBLEM_STATUS.MY_WORD_INVALID).toBe(422);
    expect(PROBLEM_STATUS.MY_WORD_NOT_FOUND).toBe(404);
  });
});
