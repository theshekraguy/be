import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  EMPTY_NOTE_DOC,
  NOTE_DOC_LIMITS,
  NOTE_MARK_TYPES,
  NoteDoc,
  UpsertNoteRequest,
  normaliseNoteDoc,
  noteDocLines,
  noteDocPlainText,
  noteDocToMarkdown,
  parseNoteDoc,
  type NoteBlock,
  type NoteMarkType,
  type NoteText,
} from '../index.js';

const t = (text: string, ...marks: NoteMarkType[]): NoteText =>
  marks.length === 0
    ? { type: 'text', text }
    : { type: 'text', text, marks: marks.map((type) => ({ type })) };
const p = (...runs: NoteText[]): NoteBlock =>
  runs.length === 0 ? { type: 'paragraph' } : { type: 'paragraph', content: runs };
const ul = (...items: NoteText[][]): NoteBlock => ({
  type: 'bullet_list',
  content: items.map((runs) => ({
    type: 'list_item',
    content: [runs.length === 0 ? { type: 'paragraph' } : { type: 'paragraph', content: runs }],
  })),
});
const doc = (...content: NoteBlock[]): NoteDoc => ({ type: 'doc', content });

// ── generators ──────────────────────────────────────────────────────────────────
/** Text with Bangla, Latin, spaces and Markdown-significant characters; no line break. */
const textArb = fc
  .array(
    fc.constantFrom('a', 'Z', 'গ', 'া', 'ক্ষ', ' ', '*', '_', '=', '#', '-', '1', '.', '\\', '•'),
    {
      minLength: 1,
      maxLength: 12,
    },
  )
  .map((parts) => parts.join(''));
const marksArb = fc.subarray([...NOTE_MARK_TYPES]);
const runArb = fc.tuple(textArb, marksArb).map(([text, marks]) => t(text, ...marks));
const runsArb = fc.array(runArb, { maxLength: 5 });
const blockArb: fc.Arbitrary<NoteBlock> = fc.oneof(
  runsArb.map((runs) => p(...runs)),
  fc.array(runsArb, { minLength: 1, maxLength: 4 }).map((items) => ul(...items)),
);
const noteDocArb: fc.Arbitrary<NoteDoc> = fc
  .array(blockArb, { minLength: 1, maxLength: 6 })
  .map((blocks) => doc(...blocks));

describe('NoteDoc — the DBQ14 format, a strict subset of ProseMirror JSON', () => {
  it('accepts paragraphs, bullet lists and the three marks', () => {
    const d = doc(
      p(t('present perfect: '), t('has/have', 'bold'), t(' + V3', 'italic', 'highlight')),
      ul([t('আমি খেয়েছি')], [t('I have eaten', 'bold')]),
      p(),
    );
    expect(NoteDoc.safeParse(d).success).toBe(true);
    expect(NoteDoc.safeParse(EMPTY_NOTE_DOC).success).toBe(true);
  });

  it('refuses anything outside the subset', () => {
    const bad: unknown[] = [
      {},
      { type: 'doc', content: [] },
      { type: 'doc', content: [{ type: 'heading', content: [t('x')] }] },
      doc({ type: 'paragraph', content: [{ type: 'text', text: '' }] } as never),
      doc(p(t('a\nb'))),
      doc(p({ type: 'text', text: 'x', marks: [{ type: 'underline' }] } as never)),
      doc(p({ type: 'text', text: 'x', marks: [{ type: 'bold' }, { type: 'bold' }] })),
      doc(p({ type: 'text', text: 'x', marks: [{ type: 'bold', attrs: {} }] } as never)),
      doc({ type: 'paragraph', attrs: { align: 'left' } } as never),
      { type: 'doc', content: [p()], attrs: {} },
      doc({ type: 'bullet_list', content: [] } as never),
      // A nested list: list_item holds exactly one paragraph.
      doc({
        type: 'bullet_list',
        content: [{ type: 'list_item', content: [p(t('a')), ul([t('b')])] }],
      } as never),
      doc({ type: 'paragraph', text: 'old shape' } as never),
    ];
    for (const value of bad)
      expect(NoteDoc.safeParse(value).success, JSON.stringify(value)).toBe(false);
  });

  it('bounds the serialised size and the block count', () => {
    const big = doc(p(t('x'.repeat(NOTE_DOC_LIMITS.serialisedChars))));
    expect(NoteDoc.safeParse(big).success).toBe(false);
    const many = doc(...Array.from({ length: NOTE_DOC_LIMITS.blocks + 1 }, () => p()));
    expect(NoteDoc.safeParse(many).success).toBe(false);
  });

  it('is what a note write must carry now (server validation tightened)', () => {
    const base = { clientUpdatedAt: '2026-12-05T09:00:00.000Z', baseUpdatedAt: null };
    expect(
      UpsertNoteRequest.safeParse({ ...base, bodyRich: doc(p(t('x'))), bodyPlain: 'x' }).success,
    ).toBe(true);
    expect(UpsertNoteRequest.safeParse({ ...base, bodyRich: {}, bodyPlain: '' }).success).toBe(
      false,
    );
  });
});

describe('noteDocPlainText', () => {
  it('writes one line per paragraph or list item, marks dropped', () => {
    const d = doc(p(t('has '), t('V3', 'bold')), ul([t('one')], []), p());
    expect(noteDocPlainText(d)).toBe('has V3\none\n\n');
    expect(noteDocPlainText(EMPTY_NOTE_DOC)).toBe('');
  });

  it('keeps every character of every run, in order (property)', () => {
    fc.assert(
      fc.property(noteDocArb, (d) => {
        const lines = noteDocLines(d).map((l) => l.runs.map((r) => r.text).join(''));
        expect(noteDocPlainText(d)).toBe(lines.join('\n'));
        expect(noteDocPlainText(d).split('\n')).toHaveLength(lines.length);
      }),
    );
  });
});

describe('noteDocToMarkdown', () => {
  it('writes paragraphs, lists and marks', () => {
    const d = doc(
      p(t('has/have ', 'bold'), t('+ V3')),
      ul([t('ate', 'italic')], [t('eaten', 'highlight')]),
      p(t('bold ', 'bold'), t('and', 'bold', 'italic'), t('!', 'bold')),
      // A space at a run's edge closes its marks: the space itself is never marked.
      p(t('bold and ', 'bold'), t('italic', 'bold', 'italic')),
    );
    expect(noteDocToMarkdown(d)).toBe(
      '**has/have** + V3\n\n- _ate_\n- ==eaten==\n\n**bold** **_and_!**\n\n**bold and** **_italic_**',
    );
  });

  it('escapes Markdown the learner typed, so it exports as written', () => {
    expect(noteDocToMarkdown(doc(p(t('# not a heading'))))).toBe('\\# not a heading');
    expect(noteDocToMarkdown(doc(p(t('- not a list'))))).toBe('\\- not a list');
    expect(noteDocToMarkdown(doc(p(t('1. not a list'))))).toBe('1\\. not a list');
    expect(noteDocToMarkdown(doc(p(t('a*b_c=d'))))).toBe('a\\*b\\_c\\=d');
    expect(noteDocToMarkdown(doc(ul([t('> quote')])))).toBe('- \\> quote');
  });

  it('keeps whitespace outside the delimiters', () => {
    expect(noteDocToMarkdown(doc(p(t('a'), t(' b ', 'bold'), t('c'))))).toBe('a **b** c');
    expect(noteDocToMarkdown(doc(p(t('x', 'bold'), t('   ', 'bold'))))).toBe('**x**   ');
    expect(noteDocToMarkdown(EMPTY_NOTE_DOC)).toBe('');
  });

  it('never throws, balances every delimiter, and keeps the text (property)', () => {
    fc.assert(
      fc.property(noteDocArb, (d) => {
        const md = noteDocToMarkdown(d);
        // Unescaped delimiters come in pairs.
        const unescaped = md.replace(/\\./g, '');
        expect((unescaped.match(/\*\*/g) ?? []).length % 2).toBe(0);
        expect((unescaped.match(/==/g) ?? []).length % 2).toBe(0);
        expect((unescaped.match(/_/g) ?? []).length % 2).toBe(0);
        // Dropping delimiters and escapes gives back every visible character.
        const letters = (s: string): string => s.replace(/[\s*_=\\#\-.\d•>]/g, '');
        expect(letters(unescaped.replace(/\*\*|==|_/g, ''))).toBe(letters(noteDocPlainText(d)));
      }),
    );
  });
});

describe('normaliseNoteDoc / parseNoteDoc', () => {
  it('joins runs with the same marks, orders marks and joins neighbouring lists', () => {
    const messy: NoteDoc = doc(
      { type: 'paragraph', content: [] },
      p(t('a', 'italic', 'bold'), t('b', 'bold', 'italic'), t('c')),
      ul([t('1')]),
      ul([t('2')]),
    );
    expect(normaliseNoteDoc(messy)).toEqual(
      doc(p(), p(t('ab', 'bold', 'italic'), t('c')), ul([t('1')], [t('2')])),
    );
  });

  it('is idempotent and keeps the plain text (property)', () => {
    fc.assert(
      fc.property(noteDocArb, (d) => {
        const once = normaliseNoteDoc(d);
        expect(normaliseNoteDoc(once)).toEqual(once);
        expect(noteDocPlainText(once)).toBe(noteDocPlainText(d));
        expect(NoteDoc.safeParse(once).success).toBe(true);
      }),
    );
  });

  it('round-trips through JSON as itself (property)', () => {
    fc.assert(
      fc.property(noteDocArb, (d) => {
        const once = normaliseNoteDoc(d);
        expect(parseNoteDoc(JSON.parse(JSON.stringify(once)))).toEqual(once);
      }),
    );
  });

  it('reads a body that is not a document as null, never throwing', () => {
    expect(parseNoteDoc({})).toBeNull();
    expect(parseNoteDoc(null)).toBeNull();
    expect(parseNoteDoc({ type: 'doc', text: 'old' })).toBeNull();
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const parsed = parseNoteDoc(value);
        expect(parsed === null || NoteDoc.safeParse(parsed).success).toBe(true);
      }),
    );
  });
});
