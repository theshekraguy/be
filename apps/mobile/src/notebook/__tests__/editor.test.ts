import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  EMPTY_NOTE_DOC,
  NOTE_MARK_TYPES,
  NoteDoc,
  normaliseNoteDoc,
  noteDocPlainText,
  type NoteBlock,
  type NoteMarkType,
  type NoteText,
} from '@boro/schemas';
import {
  BULLET,
  activeMarks,
  applyTextChange,
  diffTexts,
  docFromEditor,
  editorFromDoc,
  emptyEditor,
  fieldShowsEdit,
  pendingCaret,
  settleCaret,
  CARET_REASSERTS,
  type PendingCaret,
  inList,
  runsOf,
  toggleBullet,
  toggleMark,
  type EditorState,
} from '../editor';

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

/** Types `text` at `at`, as the input would report it. */
function type(state: EditorState, at: number, text: string): EditorState {
  return applyTextChange(state, state.text.slice(0, at) + text + state.text.slice(at), at).state;
}

function typeAll(state: EditorState, text: string): EditorState {
  let s = state;
  for (const ch of text) s = type(s, s.text.length, ch);
  return s;
}

// ── generators ──────────────────────────────────────────────────────────────────
// No paragraph may start with the bullet's own characters: the editor would read it
// as a list item (the one thing its text cannot tell apart).
const textArb = fc
  .array(fc.constantFrom('a', 'b', 'ক', 'া', ' ', '*', '•'), { minLength: 1, maxLength: 6 })
  .map((parts) => parts.join(''));
const runArb = fc
  .tuple(textArb, fc.subarray([...NOTE_MARK_TYPES]))
  .map(([text, marks]) => t(text, ...marks));
const runsArb = fc.array(runArb, { maxLength: 4 });
const blockArb: fc.Arbitrary<NoteBlock> = fc.oneof(
  runsArb.map((runs) => p(...runs)),
  fc.array(runsArb, { minLength: 1, maxLength: 3 }).map((items) => ul(...items)),
);
const docArb = fc
  .array(blockArb, { minLength: 1, maxLength: 5 })
  .map((blocks) => normaliseNoteDoc(doc(...blocks)))
  .filter(
    (d) =>
      !noteDocPlainText(d)
        .split('\n')
        .some((line, i) => startsAsBullet(d, i, line)),
  );

function startsAsBullet(d: NoteDoc, lineIndex: number, line: string): boolean {
  // A paragraph line starting with "• " would read back as a list item.
  let i = 0;
  for (const block of d.content) {
    if (block.type === 'paragraph') {
      if (i === lineIndex) return line.startsWith(BULLET);
      i++;
    } else {
      i += block.content.length;
    }
  }
  return false;
}

/** An edit the input could report: a span replaced by some text. */
const editArb = fc.record({
  a: fc.nat(),
  b: fc.nat(),
  insert: fc.oneof(
    fc.constant(''),
    fc.constant('\n'),
    fc.constant(BULLET),
    fc.constantFrom('x', 'ক', ' ', '•'),
    fc.string({ maxLength: 4 }),
  ),
});
const opArb = fc.oneof(
  editArb.map((e) => ({ kind: 'edit' as const, ...e })),
  fc
    .record({ a: fc.nat(), b: fc.nat(), mark: fc.constantFrom(...NOTE_MARK_TYPES) })
    .map((e) => ({ kind: 'mark' as const, ...e })),
  fc.record({ a: fc.nat(), b: fc.nat() }).map((e) => ({ kind: 'bullet' as const, ...e })),
);

function wellFormed(state: EditorState): void {
  for (const type of NOTE_MARK_TYPES) {
    let last = -1;
    for (const r of state.marks[type]) {
      expect(r.start).toBeGreaterThan(last);
      expect(r.end).toBeGreaterThan(r.start);
      expect(r.end).toBeLessThanOrEqual(state.text.length);
      last = r.end;
    }
  }
}

describe('the NoteDoc ⇄ editor conversion', () => {
  it('lays a note out one line per block, a list item behind a bullet', () => {
    const d = doc(p(t('has '), t('V3', 'bold')), ul([t('ate')], [t('eaten', 'highlight')]));
    const state = editorFromDoc(d);
    expect(state.text).toBe(`has V3\n${BULLET}ate\n${BULLET}eaten`);
    expect(state.marks.bold).toEqual([{ start: 4, end: 6 }]);
    expect(docFromEditor(state)).toEqual(d);
  });

  it('reads an empty editor as the empty note', () => {
    expect(docFromEditor(emptyEditor())).toEqual(EMPTY_NOTE_DOC);
    expect(editorFromDoc(EMPTY_NOTE_DOC).text).toBe('');
  });

  it('round-trips every normalised document exactly (property)', () => {
    fc.assert(
      fc.property(docArb, (d) => {
        expect(docFromEditor(editorFromDoc(d))).toEqual(d);
      }),
    );
  });

  it('always produces a valid NoteDoc, whatever was typed (property)', () => {
    fc.assert(
      fc.property(docArb, fc.array(opArb, { maxLength: 12 }), (d, ops) => {
        let state = editorFromDoc(d);
        for (const op of ops) {
          const len = state.text.length + 1;
          const from = Math.min(op.a % len, op.b % len);
          const to = Math.max(op.a % len, op.b % len);
          if (op.kind === 'edit') {
            const next = state.text.slice(0, from) + op.insert + state.text.slice(to);
            state = applyTextChange(state, next, from).state;
          } else if (op.kind === 'mark') {
            state = toggleMark(state, op.mark, { start: from, end: to });
          } else {
            state = toggleBullet(state, { start: from, end: to }).state;
          }
          wellFormed(state);
        }
        const out = docFromEditor(state);
        expect(NoteDoc.safeParse(out).success).toBe(true);
        // Nothing typed is lost: the document's text is the editor's, minus bullets.
        const expected = state.text
          .split('\n')
          .map((line) => (line.startsWith(BULLET) ? line.slice(BULLET.length) : line))
          .join('\n');
        expect(noteDocPlainText(out)).toBe(expected);
      }),
    );
  });
});

describe('typing', () => {
  it('finds the changed span between two texts', () => {
    expect(diffTexts('abc', 'abXc')).toEqual({ from: 2, to: 2, insert: 'X' });
    expect(diffTexts('abc', 'ac')).toEqual({ from: 1, to: 2, insert: '' });
    expect(diffTexts('abc', 'aYc')).toEqual({ from: 1, to: 2, insert: 'Y' });
    expect(diffTexts('abc', 'abc')).toEqual({ from: 3, to: 3, insert: '' });
  });

  it('carries the mark of the text it continues, and not past a line start', () => {
    let s = editorFromDoc(doc(p(t('bold', 'bold'), t(' plain'))));
    s = type(s, 4, 'er');
    expect(docFromEditor(s)).toEqual(doc(p(t('bolder', 'bold'), t(' plain'))));
    s = type(s, s.text.length, 'X');
    expect(docFromEditor(s)).toEqual(doc(p(t('bolder', 'bold'), t(' plainX'))));
  });

  it('types with the marks a toggle set on an empty selection', () => {
    let s = typeAll(emptyEditor(), 'a ');
    s = toggleMark(s, 'bold', { start: 2, end: 2 });
    expect(activeMarks(s, { start: 2, end: 2 })).toEqual(['bold']);
    s = typeAll(s, 'bc');
    expect(docFromEditor(s)).toEqual(doc(p(t('a '), t('bc', 'bold'))));
    s = toggleMark(s, 'bold', { start: 4, end: 4 });
    s = typeAll(s, 'd');
    expect(docFromEditor(s)).toEqual(doc(p(t('a '), t('bc', 'bold'), t('d'))));
  });

  it('continues a list on Enter, and leaves it on Enter at an empty item', () => {
    let s = toggleBullet(typeAll(emptyEditor(), 'one'), { start: 0, end: 0 }).state;
    expect(s.text).toBe(`${BULLET}one`);
    const enter = applyTextChange(s, `${s.text}\n`, s.text.length);
    expect(enter.state.text).toBe(`${BULLET}one\n${BULLET}`);
    expect(enter.selection).toEqual({
      start: enter.state.text.length,
      end: enter.state.text.length,
    });
    s = typeAll(enter.state, 'two');
    const again = applyTextChange(s, `${s.text}\n`, s.text.length).state;
    const out = applyTextChange(again, `${again.text}\n`, again.text.length);
    expect(out.state.text).toBe(`${BULLET}one\n${BULLET}two\n`);
    expect(docFromEditor(out.state)).toEqual(doc(ul([t('one')], [t('two')]), p()));
  });

  it('places an ambiguous Enter where the caret was', () => {
    const s = editorFromDoc(doc(ul([t('a')], [t('b')])));
    // Enter at the end of "a": the new "\n" could be read as after the existing one.
    const caret = BULLET.length + 1;
    const next = `${s.text.slice(0, caret)}\n${s.text.slice(caret)}`;
    const out = applyTextChange(s, next, caret);
    expect(out.state.text).toBe(`${BULLET}a\n${BULLET}\n${BULLET}b`);
  });

  it('takes the whole bullet when a deletion cuts into it', () => {
    const s = editorFromDoc(doc(ul([t('item')])));
    // Backspace just after the bullet deletes its space…
    const out = applyTextChange(s, `•item`, BULLET.length);
    expect(out.state.text).toBe('item');
    expect(out.selection).toEqual({ start: 0, end: 0 });
    expect(docFromEditor(out.state)).toEqual(doc(p(t('item'))));
  });

  it('drops a mark inside deleted text and keeps the rest', () => {
    let s = editorFromDoc(doc(p(t('ab'), t('cd', 'italic'), t('ef'))));
    s = applyTextChange(s, 'abdef').state;
    expect(docFromEditor(s)).toEqual(doc(p(t('ab'), t('d', 'italic'), t('ef'))));
  });
});

describe('the toolbar', () => {
  it('marks a selection, and unmarks it when all of it has the mark', () => {
    let s = typeAll(emptyEditor(), 'hello world');
    s = toggleMark(s, 'highlight', { start: 0, end: 5 });
    expect(activeMarks(s, { start: 0, end: 5 })).toEqual(['highlight']);
    expect(activeMarks(s, { start: 0, end: 7 })).toEqual([]);
    s = toggleMark(s, 'highlight', { start: 0, end: 7 });
    expect(s.marks.highlight).toEqual([{ start: 0, end: 7 }]);
    s = toggleMark(s, 'highlight', { start: 2, end: 4 });
    expect(docFromEditor(s)).toEqual(
      doc(p(t('he', 'highlight'), t('ll'), t('o w', 'highlight'), t('orld'))),
    );
  });

  it('turns every touched line into a list item, then back', () => {
    const s = editorFromDoc(doc(p(t('a')), p(t('b')), p(t('c'))));
    const on = toggleBullet(s, { start: 0, end: 3 });
    expect(on.state.text).toBe(`${BULLET}a\n${BULLET}b\nc`);
    expect(on.selection).toEqual({ start: BULLET.length, end: 3 + 2 * BULLET.length });
    expect(inList(on.state, { start: 0, end: 0 })).toBe(true);
    const off = toggleBullet(on.state, { start: 0, end: on.state.text.indexOf('b') });
    expect(off.state.text).toBe('a\nb\nc');
  });

  it('keeps marks in place when a bullet is added before them', () => {
    const s = editorFromDoc(doc(p(t('x'), t('y', 'bold'))));
    const on = toggleBullet(s, { start: 1, end: 1 });
    expect(docFromEditor(on.state)).toEqual(doc(ul([t('x'), t('y', 'bold')])));
  });

  it('cuts the text into runs at every mark boundary', () => {
    const s = editorFromDoc(doc(p(t('a'), t('b', 'bold', 'italic'), t('c', 'italic'))));
    expect(runsOf(s)).toEqual([
      { text: 'a', marks: [] },
      { text: 'b', marks: ['bold', 'italic'] },
      { text: 'c', marks: ['italic'] },
    ]);
    expect(runsOf(emptyEditor())).toEqual([]);
  });
});

// ── the field and the model (founder's phone pass, 2026-12-05, P156) ────────────

/** The learner's own edit: `next` as the field reports it, with the caret before it. */
function edit(state: EditorState, next: string, caret = state.text.length) {
  const update = applyTextChange(state, next, caret);
  return { update, echo: !fieldShowsEdit(state, next, update) };
}

/** Every range moved by the edit, and none on what it put in. */
function shiftedMarks(
  before: EditorState,
  from: number,
  to: number,
  insertLength: number,
): Record<NoteMarkType, { start: number; end: number }[]> {
  const delta = insertLength - (to - from);
  const out = {} as Record<NoteMarkType, { start: number; end: number }[]>;
  for (const type of NOTE_MARK_TYPES) {
    out[type] = before.marks[type].map((r) =>
      r.start >= to ? { start: r.start + delta, end: r.end + delta } : r,
    );
  }
  return out;
}

// Bangla with conjuncts, one UTF-16 unit per code point, as the field reports them.
const BIGGAN = 'বিজ্ঞান'; // ব ি জ ্ ঞ া ন
const KSHAMA = 'ক্ষমা'; // ক ্ ষ ম া

describe('what is sent back to the field', () => {
  it('does not echo typing into a plain list, Bangla conjuncts included', () => {
    let s = toggleBullet(typeAll(emptyEditor(), 'one'), { start: 0, end: 0 }).state;
    s = applyTextChange(s, `${s.text}\n`, s.text.length).state;
    for (const ch of BIGGAN) {
      const { update, echo } = edit(s, s.text + ch);
      expect(echo).toBe(false);
      expect(update.state.text).toBe(s.text + ch);
      s = update.state;
    }
    expect(s.text).toBe(`${BULLET}one\n${BULLET}${BIGGAN}`);
    expect(docFromEditor(s)).toEqual(doc(ul([t('one')], [t(BIGGAN)])));
  });

  it('does not echo a keyboard rewriting a whole Bangla word', () => {
    const s = editorFromDoc(doc(ul([t('one')], [t('ক্ষ')])));
    // A phonetic keyboard replaces its composing word: "ক্ষ" → "ক্ষমা".
    const next = s.text.replace(/ক্ষ$/u, KSHAMA);
    const { update, echo } = edit(s, next);
    expect(echo).toBe(false);
    expect(update.state.text).toBe(next);
    expect(docFromEditor(update.state)).toEqual(doc(ul([t('one')], [t(KSHAMA)])));
  });

  it('does not echo typing on a plain line while another line is bold', () => {
    const s = editorFromDoc(doc(p(t('head', 'bold')), ul([t('item')])));
    expect(edit(s, `${s.text}s`).echo).toBe(false);
    // Deleting a letter of the plain item, too.
    expect(edit(s, s.text.slice(0, -1)).echo).toBe(false);
  });

  it('sends the runs when the field cannot already show the model', () => {
    const plain = editorFromDoc(doc(ul([t('a')])));
    // Into an empty field: no run exists yet to carry the text's style.
    expect(edit(emptyEditor(), 'a', 0).echo).toBe(true);
    // Deleting everything.
    expect(edit(plain, '', 1).echo).toBe(true);
    // A list rule: Enter in an item adds a bullet the field does not have.
    expect(edit(plain, `${plain.text}\n`).echo).toBe(true);
    // Typing on a line with a mark, or right after a marked line break.
    const bold = editorFromDoc(doc(p(t('a'), t('b', 'bold')), p(t('c'))));
    expect(edit(bold, 'aXb\nc', 1).echo).toBe(true);
    const markedBreak = toggleMark(editorFromDoc(doc(p(t('ab')), p(t('c')))), 'bold', {
      start: 0,
      end: 3,
    });
    expect(edit(markedBreak, 'ab\nXc', 3).echo).toBe(true);
    // Typing with a mark switched on at the caret.
    const stored = toggleMark(plain, 'bold', { start: 3, end: 3 });
    expect(edit(stored, `${stored.text}x`).echo).toBe(true);
    // Pasting across lines into a note that has a mark.
    expect(edit(bold, 'ab\nc\nd').echo).toBe(true);
  });

  it('trusts the field only for an edit inside unmarked text (property)', () => {
    fc.assert(
      fc.property(docArb, editArb, (d, op) => {
        const state = editorFromDoc(d);
        const len = state.text.length + 1;
        const a = Math.min(op.a % len, op.b % len);
        const b = Math.max(op.a % len, op.b % len);
        const next = state.text.slice(0, a) + op.insert + state.text.slice(b);
        const update = applyTextChange(state, next, a);
        if (!fieldShowsEdit(state, next, update)) return;
        expect(update.selection).toBeNull();
        expect(update.state.text).toBe(next);
        const { from, to, insert } = diffTexts(state.text, next);
        expect(update.state.marks).toEqual(shiftedMarks(state, from, to, insert.length));
      }),
    );
  });
});

describe('the caret a rule asks for', () => {
  it('holds a Bangla list item’s new bullet against the two moves Android makes', () => {
    const s = editorFromDoc(doc(ul([t(BIGGAN)], [t(KSHAMA)])));
    // Enter at the end of the first item, which is not the end of the text.
    const caret = BULLET.length + BIGGAN.length;
    const next = `${s.text.slice(0, caret)}\n${s.text.slice(caret)}`;
    const out = applyTextChange(s, next, caret);
    const want = { start: caret + 1 + BULLET.length, end: caret + 1 + BULLET.length };
    expect(out.selection).toEqual(want);
    expect(out.state.text.slice(want.start)).toBe(`\n${BULLET}${KSHAMA}`);

    let pending: PendingCaret | null = pendingCaret(want);
    // 1. The command ran before the new text: clamped to where the field already was.
    let step = settleCaret(pending, { start: caret + 1, end: caret + 1 });
    expect(step.reassert).toEqual(want);
    pending = step.pending;
    // 2. The whole-text replace scaled it: floor(c × new / old) — one short.
    const scaled = Math.floor(((caret + 1) * out.state.text.length) / next.length);
    expect(scaled).toBe(want.start - 1);
    step = settleCaret(pending, { start: scaled, end: scaled });
    expect(step.reassert).toEqual(want);
    pending = step.pending;
    // 3. It lands.
    step = settleCaret(pending, want);
    expect(step).toEqual({ pending: null, reassert: null });
  });

  it('gives the caret back to the learner after the allowed reasserts', () => {
    let pending: PendingCaret | null = pendingCaret({ start: 4, end: 4 });
    for (let i = 0; i < CARET_REASSERTS; i++) {
      const step = settleCaret(pending, { start: 0, end: 0 });
      expect(step.reassert).toEqual({ start: 4, end: 4 });
      pending = step.pending;
    }
    expect(settleCaret(pending, { start: 0, end: 0 })).toEqual({ pending: null, reassert: null });
    expect(settleCaret(null, { start: 1, end: 1 })).toEqual({ pending: null, reassert: null });
  });

  it('puts the caret at the very end after a list rule on the last item', () => {
    let s = toggleBullet(typeAll(emptyEditor(), KSHAMA), { start: 0, end: 0 }).state;
    const enter = applyTextChange(s, `${s.text}\n`, s.text.length);
    expect(enter.selection).toEqual({
      start: enter.state.text.length,
      end: enter.state.text.length,
    });
    s = enter.state;
    // Backspace over the new bullet's space ends the list and puts the caret where
    // the bullet was: the end of the text, after the last letter.
    const back = applyTextChange(s, s.text.slice(0, -1), s.text.length - 1);
    expect(back.state.text).toBe(`${BULLET}${KSHAMA}\n`);
    expect(back.selection).toEqual({ start: back.state.text.length, end: back.state.text.length });
  });
});
