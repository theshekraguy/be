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
