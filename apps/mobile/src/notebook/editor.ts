/**
 * The Notebook editor's model (T-047b, `03 RV-7`, DBQ14, `24 §5` P125) — pure, so it
 * runs in Vitest with no React Native.
 *
 * **Why this shape.** The editor is ONE plain multiline `TextInput` (no native module,
 * so Expo Go runs it). Its text is the note, one line per block; a list item's line
 * starts with `BULLET`. Bold, italic and highlight are kept beside the text as ranges,
 * and the input renders them as nested `<Text>` runs. Every keystroke arrives as the
 * input's whole new text, so `applyTextChange` diffs it against the old text and moves
 * the ranges with it — the same thing a ProseMirror transaction's position mapping
 * does, for a document that is only lines.
 *
 * - **Marks** live per type as sorted, non-overlapping `[start, end)` ranges over the
 *   text. Text typed inside or right after marked text takes its marks (ProseMirror's
 *   inclusive marks); a toolbar toggle with nothing selected sets the marks for what is
 *   typed next (`stored`, ProseMirror's stored marks).
 * - **Lists**: Enter at the end of a list item starts another; Enter on an empty item,
 *   or deleting into a `BULLET`, turns the line back into a paragraph. The bullet button
 *   adds or removes the prefix on every line the selection touches.
 * - `docFromEditor` / `editorFromDoc` convert to and from `NoteDoc`; for a normalised
 *   document the round trip is exact (a property test).
 */
import {
  EMPTY_NOTE_DOC,
  NOTE_MARK_TYPES,
  normaliseNoteDoc,
  noteDocLines,
  type NoteBlock,
  type NoteDoc,
  type NoteMarkType,
  type NoteText,
} from '@boro/schemas';

/** The prefix of a list item's line: a bullet and a space. */
export const BULLET = '• ';

export interface Range {
  readonly start: number;
  readonly end: number;
}

export type MarkRanges = Readonly<Record<NoteMarkType, readonly Range[]>>;

export interface EditorState {
  readonly text: string;
  readonly marks: MarkRanges;
  /** Marks for the next typed text, set by a toggle with an empty selection. */
  readonly stored: readonly NoteMarkType[] | null;
}

export interface Selection {
  readonly start: number;
  readonly end: number;
}

/** A state and, when the edit moved the caret somewhere the input cannot know, where. */
export interface EditorUpdate {
  readonly state: EditorState;
  readonly selection: Selection | null;
}

const NO_MARKS: MarkRanges = { bold: [], italic: [], highlight: [] };

export function emptyEditor(): EditorState {
  return { text: '', marks: NO_MARKS, stored: null };
}

// ── ranges ──────────────────────────────────────────────────────────────────────

/** Sorted, merged, non-empty, inside `[0, length]`. */
function normaliseRanges(ranges: readonly Range[], length: number): Range[] {
  const clipped = ranges
    .map((r) => ({
      start: Math.max(0, Math.min(r.start, length)),
      end: Math.max(0, Math.min(r.end, length)),
    }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Range[] = [];
  for (const r of clipped) {
    const last = out[out.length - 1];
    if (last !== undefined && r.start <= last.end) {
      out[out.length - 1] = { start: last.start, end: Math.max(last.end, r.end) };
    } else {
      out.push(r);
    }
  }
  return out;
}

function addRange(ranges: readonly Range[], add: Range, length: number): Range[] {
  return normaliseRanges([...ranges, add], length);
}

function removeRange(ranges: readonly Range[], cut: Range): Range[] {
  const out: Range[] = [];
  for (const r of ranges) {
    if (r.end <= cut.start || r.start >= cut.end) {
      out.push(r);
      continue;
    }
    if (r.start < cut.start) out.push({ start: r.start, end: cut.start });
    if (r.end > cut.end) out.push({ start: cut.end, end: r.end });
  }
  return out;
}

function covers(ranges: readonly Range[], span: Range): boolean {
  return ranges.some((r) => r.start <= span.start && r.end >= span.end);
}

function hasMarkAt(ranges: readonly Range[], index: number): boolean {
  return ranges.some((r) => r.start <= index && index < r.end);
}

/** The marks on the character at `index`. */
function marksOfChar(state: EditorState, index: number): NoteMarkType[] {
  return NOTE_MARK_TYPES.filter((m) => hasMarkAt(state.marks[m], index));
}

/**
 * The marks text typed at `pos` takes: the character before it on the same line, else
 * the one after it on the same line, else none.
 */
export function marksAt(state: EditorState, pos: number): NoteMarkType[] {
  const before = state.text[pos - 1];
  if (pos > 0 && before !== undefined && before !== '\n') return marksOfChar(state, pos - 1);
  const after = state.text[pos];
  if (after !== undefined && after !== '\n') return marksOfChar(state, pos);
  return [];
}

// ── lines ───────────────────────────────────────────────────────────────────────

interface Line {
  /** Index of the line's first character. */
  readonly start: number;
  /** Index just past its last character (the `\n`, or the end of the text). */
  readonly end: number;
  readonly bullet: boolean;
}

export function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    const end = nl === -1 ? text.length : nl;
    lines.push({
      start,
      end,
      bullet: text.startsWith(BULLET, start) && end - start >= BULLET.length,
    });
    if (nl === -1) return lines;
    start = nl + 1;
  }
}

function lineAt(lines: readonly Line[], pos: number): Line {
  for (const line of lines) if (pos >= line.start && pos <= line.end) return line;
  // `pos` is always inside the text; the last line is the safe answer.
  return lines[lines.length - 1] as Line;
}

// ── the one primitive edit ──────────────────────────────────────────────────────

/** Replaces `[from, to)` with `insert`, moving every range; the insert takes `insertMarks`. */
function replace(
  state: EditorState,
  from: number,
  to: number,
  insert: string,
  insertMarks: readonly NoteMarkType[],
): EditorState {
  const text = state.text.slice(0, from) + insert + state.text.slice(to);
  const delta = insert.length - (to - from);
  // A boundary before the edit stays, one after it moves by the change in length, and
  // one inside the removed text collapses onto the edit point.
  const map = (x: number): number => (x <= from ? x : x >= to ? x + delta : from);
  const inserted: Range = { start: from, end: from + insert.length };
  const marks = {} as Record<NoteMarkType, Range[]>;
  for (const type of NOTE_MARK_TYPES) {
    let ranges = state.marks[type].map((r) => ({ start: map(r.start), end: map(r.end) }));
    if (insert.length > 0) {
      // A range that spanned the edit point now spans the insert; the insert's own
      // marks decide, either way.
      ranges = insertMarks.includes(type)
        ? addRange(ranges, inserted, text.length)
        : removeRange(normaliseRanges(ranges, text.length), inserted);
    }
    marks[type] = normaliseRanges(ranges, text.length);
  }
  return { text, marks, stored: null };
}

function mapPos(pos: number, from: number, to: number, insertLength: number): number {
  if (pos <= from) return pos;
  if (pos >= to) return pos + insertLength - (to - from);
  return from + insertLength;
}

// ── what the input reports ──────────────────────────────────────────────────────

/** The changed span between two texts: a common prefix and suffix, the rest replaced. */
export function diffTexts(
  before: string,
  after: string,
): { readonly from: number; readonly to: number; readonly insert: string } {
  let prefix = 0;
  const max = Math.min(before.length, after.length);
  while (prefix < max && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix++;
  let suffix = 0;
  while (
    suffix < max - prefix &&
    before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
  ) {
    suffix++;
  }
  return {
    from: prefix,
    to: before.length - suffix,
    insert: after.slice(prefix, after.length - suffix),
  };
}

/**
 * The input's text changed to `next`. Moves the marks with the edit and applies the
 * list rules. Returns a caret position only when a rule changed the text beyond what
 * was typed.
 */
export function applyTextChange(state: EditorState, next: string, caret?: number): EditorUpdate {
  if (next === state.text) return { state, selection: null };
  const diff = diffTexts(state.text, next);
  let { from, to } = diff;
  const { insert } = diff;
  if (insert.length === 1 && from === to && caret !== undefined) {
    // One character typed into a run of the same character (Enter after Enter) could
    // have gone anywhere in the run; the caret says where it did.
    let lo = from;
    while (lo > 0 && state.text[lo - 1] === insert) lo--;
    if (caret >= lo && caret <= from) from = to = caret;
  }
  const lines = linesOf(state.text);

  if (insert === '\n' && from === to) {
    const line = lineAt(lines, from);
    if (line.bullet) {
      if (line.end - line.start === BULLET.length) {
        // Enter on an empty list item: the line stops being a list item.
        const out = replace(state, line.start, line.start + BULLET.length, '', []);
        return { state: out, selection: { start: line.start, end: line.start } };
      }
      // Enter in a list item: the new line is a list item too.
      const out = replace(state, from, to, `\n${BULLET}`, marksAt(state, from));
      const caretAfter = from + 1 + BULLET.length;
      // The bullet itself carries no mark, whatever the line before had.
      return {
        state: unmark(out, { start: from + 1, end: caretAfter }),
        selection: { start: caretAfter, end: caretAfter },
      };
    }
  }

  if (insert.length === 0) {
    // A deletion that cuts into a bullet takes the whole bullet: the line becomes a
    // paragraph, rather than one starting with a stray "•".
    for (const line of lines) {
      const prefixEnd = line.start + BULLET.length;
      if (line.bullet && from < prefixEnd && to > line.start) {
        from = Math.min(from, line.start);
        to = Math.max(to, prefixEnd);
      }
    }
    const expanded = from !== diff.from || to !== diff.to;
    const out = replace(state, from, to, '', []);
    return { state: out, selection: expanded ? { start: from, end: from } : null };
  }

  const typedMarks = state.stored ?? marksAt(state, from);
  return { state: replace(state, from, to, insert, typedMarks), selection: null };
}

function unmark(state: EditorState, span: Range): EditorState {
  const marks = {} as Record<NoteMarkType, Range[]>;
  for (const type of NOTE_MARK_TYPES) marks[type] = removeRange(state.marks[type], span);
  return { ...state, marks };
}

// ── the toolbar ─────────────────────────────────────────────────────────────────

/** Which marks the toolbar shows as on, for this selection. */
export function activeMarks(state: EditorState, selection: Selection): readonly NoteMarkType[] {
  if (selection.start === selection.end) return state.stored ?? marksAt(state, selection.start);
  return NOTE_MARK_TYPES.filter((m) => covers(state.marks[m], selection));
}

/**
 * Bold / italic / highlight. On a selection: on if any of it lacks the mark, off if all
 * of it has it. On a caret: flips the mark for what is typed next.
 */
export function toggleMark(
  state: EditorState,
  type: NoteMarkType,
  selection: Selection,
): EditorState {
  const span: Range = {
    start: Math.min(selection.start, selection.end),
    end: Math.max(selection.start, selection.end),
  };
  if (span.start === span.end) {
    const current = state.stored ?? marksAt(state, span.start);
    const stored = current.includes(type) ? current.filter((m) => m !== type) : [...current, type];
    return { ...state, stored: NOTE_MARK_TYPES.filter((m) => stored.includes(m)) };
  }
  const has = covers(state.marks[type], span);
  const ranges = has
    ? removeRange(state.marks[type], span)
    : addRange(state.marks[type], span, state.text.length);
  return { ...state, marks: { ...state.marks, [type]: ranges }, stored: null };
}

/** Whether every line the selection touches is a list item. */
export function inList(state: EditorState, selection: Selection): boolean {
  return touchedLines(state, selection).every((l) => l.bullet);
}

function touchedLines(state: EditorState, selection: Selection): Line[] {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  return linesOf(state.text).filter(
    (l) =>
      (l.start <= end && l.end >= start) || (start === end && start >= l.start && start <= l.end),
  );
}

/**
 * The list button: every line the selection touches becomes a list item, or, if they
 * all are, a paragraph again. The selection is mapped through the change.
 */
export function toggleBullet(state: EditorState, selection: Selection): EditorUpdate {
  const lines = touchedLines(state, selection);
  const removing = lines.every((l) => l.bullet);
  let out = state;
  let sel = { start: selection.start, end: selection.end };
  // Last line first, so earlier lines' positions stay valid.
  for (const line of [...lines].reverse()) {
    if (removing) {
      out = replace(out, line.start, line.start + BULLET.length, '', []);
      sel = {
        start: mapPos(sel.start, line.start, line.start + BULLET.length, 0),
        end: mapPos(sel.end, line.start, line.start + BULLET.length, 0),
      };
    } else if (!line.bullet) {
      out = replace(out, line.start, line.start, BULLET, []);
      sel = {
        start: sel.start >= line.start ? sel.start + BULLET.length : sel.start,
        end: sel.end >= line.start ? sel.end + BULLET.length : sel.end,
      };
    }
  }
  return { state: { ...out, stored: state.stored }, selection: sel };
}

// ── rendering ───────────────────────────────────────────────────────────────────

export interface Run {
  readonly text: string;
  readonly marks: readonly NoteMarkType[];
}

/** The text cut wherever a mark starts or ends: what the input renders as `<Text>`s. */
export function runsOf(state: EditorState): Run[] {
  const cuts = new Set<number>([0, state.text.length]);
  for (const type of NOTE_MARK_TYPES) {
    for (const r of state.marks[type]) {
      cuts.add(r.start);
      cuts.add(r.end);
    }
  }
  const points = [...cuts].sort((a, b) => a - b);
  const runs: Run[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const start = points[i] as number;
    const end = points[i + 1] as number;
    if (end > start)
      runs.push({ text: state.text.slice(start, end), marks: marksOfChar(state, start) });
  }
  return runs;
}

// ── keeping the native field in step ───────────────────────────────────────────

function hasAnyMark(state: EditorState): boolean {
  return NOTE_MARK_TYPES.some((m) => state.marks[m].length > 0);
}

function markTouches(state: EditorState, span: Range): boolean {
  return NOTE_MARK_TYPES.some((m) =>
    state.marks[m].some((r) => r.start < span.end && r.end > span.start),
  );
}

/**
 * Whether the field already shows `update.state` after the learner's own edit, so
 * its runs need not be sent back to it (founder's phone pass, 2026-12-05, `24 §5`
 * P156).
 *
 * **Why it matters.** On Android every change to a `TextInput`'s children makes React
 * Native replace the field's whole text (`ReactEditText.maybeSetText` →
 * `Editable.replace(0, length, …)`). Echoing each keystroke that way re-lays out and
 * redraws every line above the caret (the founder saw them blink while typing a list)
 * and disturbs the keyboard's composition. So the runs are sent only when the field
 * cannot already be showing the model.
 *
 * **When it can.** Android grows a span over text typed at its end (React Native sets
 * its runs `EXCLUSIVE_INCLUSIVE`), and a keyboard may rewrite a whole word to change
 * one letter, so text typed next to a mark may land in it or out of it. The field is
 * trusted only where that cannot matter:
 * - no rule changed the text or the caret, nothing is waiting in `stored`, and the
 *   text was not empty before or after (an empty field has no run to grow);
 * - and either the note has no mark at all (one run, which every edit stays inside),
 *   or the edit stays on one line, and that line and the line breaks either side of
 *   it carry no mark, and the model put no mark on what was typed (a keyboard never
 *   rewrites across a line break).
 */
export function fieldShowsEdit(before: EditorState, typed: string, update: EditorUpdate): boolean {
  if (update.selection !== null || update.state.text !== typed) return false;
  if (typed === before.text) return true;
  if (before.stored !== null || update.state.stored !== null) return false;
  if (before.text.length === 0 || typed.length === 0) return false;
  if (!hasAnyMark(before) && !hasAnyMark(update.state)) return true;
  const { from, to, insert } = diffTexts(before.text, typed);
  if (insert.includes('\n') || before.text.slice(from, to).includes('\n')) return false;
  const line = lineAt(linesOf(before.text), from);
  const around: Range = {
    start: line.start > 0 ? line.start - 1 : 0,
    end: line.end < before.text.length ? line.end + 1 : line.end,
  };
  if (markTouches(before, around)) return false;
  return !markTouches(update.state, { start: from, end: from + insert.length });
}

/**
 * How many times a rule's caret is set again when the field reports somewhere else.
 * Two, because a rule's own update can move the caret twice before it settles: React
 * Native runs a view command before the mount it was sent with (Fabric's
 * `MountItemDispatcher`), so the caret is first clamped to the old text, and then the
 * text replace moves it proportionally (`SpannableStringBuilder.replace`). A third
 * report that disagrees is the learner moving the caret, and wins.
 */
export const CARET_REASSERTS = 2;

/** A caret an edit rule asked for, until the field reports it there. */
export interface PendingCaret {
  readonly selection: Selection;
  readonly reasserts: number;
}

export function pendingCaret(selection: Selection): PendingCaret {
  return { selection, reasserts: CARET_REASSERTS };
}

/**
 * The field reported `reported` while `pending` waits: done if it matches, set again
 * (`reassert`) while tries remain, otherwise given up to the learner.
 */
export function settleCaret(
  pending: PendingCaret | null,
  reported: Selection,
): { readonly pending: PendingCaret | null; readonly reassert: Selection | null } {
  if (pending === null) return { pending: null, reassert: null };
  const want = pending.selection;
  if (reported.start === want.start && reported.end === want.end) {
    return { pending: null, reassert: null };
  }
  if (pending.reasserts <= 0) return { pending: null, reassert: null };
  return { pending: { selection: want, reasserts: pending.reasserts - 1 }, reassert: want };
}

// ── NoteDoc ─────────────────────────────────────────────────────────────────────

export function editorFromDoc(doc: NoteDoc): EditorState {
  let text = '';
  const marks: Record<NoteMarkType, Range[]> = { bold: [], italic: [], highlight: [] };
  noteDocLines(doc).forEach((line, i) => {
    if (i > 0) text += '\n';
    if (line.bullet) text += BULLET;
    for (const run of line.runs) {
      const start = text.length;
      text += run.text;
      for (const m of run.marks ?? []) marks[m.type].push({ start, end: text.length });
    }
  });
  const out = {} as Record<NoteMarkType, Range[]>;
  for (const type of NOTE_MARK_TYPES) out[type] = normaliseRanges(marks[type], text.length);
  return { text, marks: out, stored: null };
}

function lineRuns(state: EditorState, start: number, end: number): NoteText[] {
  const runs: NoteText[] = [];
  for (const run of runsOf(sliceState(state, start, end))) {
    runs.push(
      run.marks.length === 0
        ? { type: 'text', text: run.text }
        : { type: 'text', text: run.text, marks: run.marks.map((type) => ({ type })) },
    );
  }
  return runs;
}

function sliceState(state: EditorState, start: number, end: number): EditorState {
  const marks = {} as Record<NoteMarkType, Range[]>;
  for (const type of NOTE_MARK_TYPES) {
    marks[type] = normaliseRanges(
      state.marks[type].map((r) => ({ start: r.start - start, end: r.end - start })),
      end - start,
    );
  }
  return { text: state.text.slice(start, end), marks, stored: null };
}

/** The editor's text and marks as a normalised `NoteDoc`. A bullet's own characters carry no mark. */
export function docFromEditor(state: EditorState): NoteDoc {
  const blocks: NoteBlock[] = [];
  for (const line of linesOf(state.text)) {
    const start = line.bullet ? line.start + BULLET.length : line.start;
    const runs = lineRuns(state, start, line.end);
    const para =
      runs.length === 0
        ? { type: 'paragraph' as const }
        : { type: 'paragraph' as const, content: runs };
    blocks.push(
      line.bullet
        ? { type: 'bullet_list', content: [{ type: 'list_item', content: [para] }] }
        : para,
    );
  }
  return blocks.length === 0 ? EMPTY_NOTE_DOC : normaliseNoteDoc({ type: 'doc', content: blocks });
}
