import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import type { CaptureMyWordResponse, MyWord, VocabPackWord } from '@boro/schemas';
import {
  canStudy,
  captureNote,
  captureOrQueue,
  capturedEventSource,
  myWordChip,
  myWordRows,
  myWordsCopyFor,
  pickables,
  queuedCaptures,
  readCaptureInput,
  withQueuedCaptures,
  type CaptureDeps,
} from '../state';

const bn = createTranslator('bn');

const ID = '0192f0e4-7b7a-7c3e-8f00-000000000001';
const WORD_ID = '0192f0e4-7b7a-7c3e-8f00-000000000002';
const SENSE_ID = '0192f0e4-7b7a-7c3e-8f00-000000000003';

const ours = (over: Partial<VocabPackWord> = {}): VocabPackWord => ({
  wordId: WORD_ID,
  lemma: 'bazaar',
  pos: ['noun'],
  cefr: 'A2',
  ipaGb: null,
  senseId: SENSE_ID,
  definitionEn: 'A market.',
  glossBn: 'বাজার',
  example: null,
  mnemonic: null,
  status: 'new',
  ...over,
});

const myWord = (over: Partial<MyWord> = {}): MyWord => ({
  id: ID,
  text: 'bazaar',
  source: 'typed',
  state: 'ready',
  capturedAt: '2026-12-04T09:00:00.000Z',
  word: ours(),
  ...over,
});

const saved = (created: boolean, word: MyWord = myWord()): CaptureMyWordResponse => ({
  myWord: word,
  created,
});

class Offline extends Error {}

function deps(send: CaptureDeps['send']): CaptureDeps & { queued: unknown[] } {
  const queued: unknown[] = [];
  return {
    queued,
    send,
    queue: async (payload) => {
      queued.push(payload);
    },
    newId: () => ID,
    newKey: () => 'key-1',
    isNetworkFailure: (err) => err instanceof Offline,
  };
}

describe('readCaptureInput', () => {
  it('reads one word as a direct capture, and a sentence as a pick', () => {
    expect(readCaptureInput(' Bazaar ')).toEqual({ kind: 'word', text: 'bazaar' });
    expect(readCaptureInput('I went to the bazaar.')).toMatchObject({ kind: 'sentence' });
    expect(readCaptureInput('১২৩')).toEqual({ kind: 'none' });
  });
});

describe('captureOrQueue — I2', () => {
  const body = { text: 'bazaar', source: 'typed' as const, contextSentence: null };

  it('saves online under a device-named id and a kept key', async () => {
    const calls: unknown[] = [];
    const d = deps(async (id, b, key) => {
      calls.push([id, b, key]);
      return saved(true);
    });
    expect(await captureOrQueue(d, body)).toEqual({ kind: 'saved', response: saved(true) });
    expect(calls).toEqual([[ID, body, 'key-1']]);
    expect(d.queued).toEqual([]);
  });

  it('queues the same capture id when the network fails', async () => {
    const d = deps(async () => {
      throw new Offline();
    });
    expect(await captureOrQueue(d, body)).toEqual({ kind: 'queued' });
    expect(d.queued).toEqual([{ captureId: ID, body }]);
  });

  it("throws the server's verdict and queues nothing", async () => {
    const d = deps(async () => {
      throw new Error('MY_WORD_INVALID');
    });
    await expect(captureOrQueue(d, body)).rejects.toThrow('MY_WORD_INVALID');
    expect(d.queued).toEqual([]);
  });
});

describe('captureNote', () => {
  it('names our lemma for a saved word, and says whether it was new', () => {
    expect(captureNote({ kind: 'saved', response: saved(true) }, 'bazaars')).toEqual({
      key: 'myWords.added',
      word: 'bazaar',
    });
    expect(captureNote({ kind: 'saved', response: saved(false) }, 'bazaar').key).toBe(
      'myWords.already',
    );
    const pending = myWord({ text: 'zarf', state: 'pending', word: null });
    expect(captureNote({ kind: 'saved', response: saved(true, pending) }, 'Zarf').word).toBe(
      'zarf',
    );
    expect(captureNote({ kind: 'queued' }, 'zarf')).toEqual({
      key: 'myWords.queued',
      word: 'zarf',
    });
    expect(bn.t('myWords.queued', { word: 'zarf' })).toContain('zarf');
  });
});

describe('capturedEventSource', () => {
  it('maps the wire source to the analytics enum', () => {
    expect(capturedEventSource('typed')).toBe('typed');
    expect(capturedEventSource('paste')).toBe('pasted');
    expect(capturedEventSource('tap_gloss')).toBe('tap_gloss');
  });
});

describe('pickables — paste a sentence', () => {
  it('offline: the phrase first, then every word, with no gloss', () => {
    expect(pickables({ phrase: 'look after', tokens: ['look', 'after'] }, null)).toEqual([
      { text: 'look after', gloss: null },
      { text: 'look', gloss: null },
      { text: 'after', gloss: null },
    ]);
  });

  it('online: drops known words and carries our gloss', () => {
    expect(
      pickables({ phrase: null, tokens: ['the', 'bazaar', 'zarf'] }, [
        { text: 'the', word: ours({ lemma: 'the', glossBn: 'টি' }), known: true },
        { text: 'bazaar', word: ours(), known: false },
        { text: 'zarf', word: null, known: false },
      ]),
    ).toEqual([
      { text: 'bazaar', gloss: 'বাজার' },
      { text: 'zarf', gloss: null },
    ]);
  });
});

describe('myWordChip', () => {
  it('shows a ready word its pack progress', () => {
    expect(myWordChip(myWord()).key).toBe('vocab.status.new');
    expect(myWordChip(myWord({ word: ours({ status: 'mature' }) })).key).toBe(
      'vocab.status.mature',
    );
  });

  it('badges an AI draft in gold with dark text, and says the rest plainly', () => {
    expect(myWordChip(myWord({ state: 'ai_draft', word: null }))).toEqual({
      key: 'myWords.state.aiDraft',
      colours: { fill: 'reward/fill', text: 'text/on-gold' },
    });
    expect(myWordChip(myWord({ state: 'pending', word: null })).key).toBe('myWords.state.pending');
    expect(myWordChip(myWord({ state: 'unavailable', word: null })).key).toBe(
      'myWords.state.unavailable',
    );
    expect(myWordChip(myWord({ state: 'ready', word: null })).key).toBe('myWords.state.pending');
  });

  it('every chip key has Bangla copy', () => {
    for (const state of ['pending', 'ai_draft', 'unavailable'] as const) {
      expect(bn.t(myWordChip(myWord({ state, word: null })).key)).not.toBe('');
    }
  });
});

describe('myWordRows and canStudy', () => {
  it('flattens pages and keeps each capture once', () => {
    const a = myWord();
    const b = myWord({ id: '0192f0e4-7b7a-7c3e-8f00-000000000009', state: 'pending', word: null });
    const rows = myWordRows([
      { data: [a, b], nextCursor: 'c' },
      { data: [b], nextCursor: null },
    ]);
    expect(rows.map((r) => r.id)).toEqual([a.id, b.id]);
    expect(canStudy(rows)).toBe(true);
    expect(canStudy([b])).toBe(false);
  });
});

// T-032 phone pass, 2026-12-05: My Words would not open with the radio off (P147).
describe('My Words offline — the device copy and the queued captures', () => {
  const OTHER = '0192f0e4-7b7a-7c3e-8f00-000000000009';
  const LEARNER = '0192f0e4-7b7a-7c3e-8f00-0000000000aa';
  const QUEUED = '0192f0e4-7b7a-7c3e-8f00-0000000000b1';
  const capture = (captureId: string, text: string, clientTs: string) => ({
    operation: 'word.capture',
    clientTs,
    payload: JSON.stringify({
      captureId,
      body: { text, source: 'typed', contextSentence: null },
    }),
  });

  it('turns queued captures into pending rows, newest first, under the device id', () => {
    const rows = queuedCaptures([
      capture(QUEUED, '  Bazaar ', '2026-12-05T06:00:00.000Z'),
      { operation: 'session.answer', clientTs: '2026-12-05T06:01:00.000Z', payload: '{}' },
      capture(OTHER, 'rickshaw', '2026-12-05T06:02:00.000Z'),
      { operation: 'word.capture', clientTs: '2026-12-05T06:03:00.000Z', payload: '{oops' },
    ]);
    expect(rows.map((r) => [r.id, r.text, r.state, r.word])).toEqual([
      [OTHER, 'rickshaw', 'pending', null],
      [QUEUED, 'bazaar', 'pending', null],
    ]);
    expect(rows[1]?.capturedAt).toBe('2026-12-05T06:00:00.000Z');
  });

  it('puts queued captures on top, and a synced one only once', () => {
    const listed = [myWord()];
    const queued = [myWord({ id: QUEUED, text: 'rickshaw', state: 'pending', word: null })];
    expect(withQueuedCaptures(listed, queued).map((r) => r.id)).toEqual([QUEUED, ID]);
    expect(withQueuedCaptures([...queued, ...listed], queued).map((r) => r.id)).toEqual([
      QUEUED,
      ID,
    ]);
  });

  it("reads back only this learner's copy, and only one it can parse", () => {
    const value = { data: [myWord()], nextCursor: null };
    expect(myWordsCopyFor({ userId: LEARNER, value }, LEARNER)?.map((r) => r.id)).toEqual([ID]);
    expect(myWordsCopyFor({ userId: LEARNER, value }, OTHER)).toBeNull();
    // A cold start offline has no learner yet: nothing is shown rather than a stranger's words.
    expect(myWordsCopyFor({ userId: LEARNER, value }, null)).toBeNull();
    expect(myWordsCopyFor({ userId: LEARNER, value: { data: 'nope' } }, LEARNER)).toBeNull();
    expect(myWordsCopyFor(null, LEARNER)).toBeNull();
  });
});
