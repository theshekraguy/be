import { z } from 'zod';

/**
 * The Notebook's rich-text body — `notes.body_rich` (`06 §7.6`, DBQ14, decided by the
 * founder 2026-12-05).
 *
 * **A small block-and-mark format of our own that is a strict subset of ProseMirror's
 * document JSON.** Every document valid here is a valid ProseMirror `doc` for a schema
 * with these node and mark names, so a ProseMirror/TipTap editor (web, admin, a later
 * native editor) can open it unchanged; the reverse does not hold, and is refused.
 *
 * ```
 * doc          → (paragraph | bullet_list)+
 * bullet_list  → list_item+
 * list_item    → paragraph            (exactly one; no nested lists)
 * paragraph    → text*                (no `content` key when empty, as ProseMirror writes it)
 * text         → { text (non-empty, no line break), marks?: bold | italic | highlight }
 * ```
 *
 * No `attrs` anywhere, no other node or mark, no extra keys (strict objects). The shape
 * fixes the depth at five (doc → bullet_list → list_item → paragraph → text), and the
 * counts and the serialised size are bounded, so a hostile body cannot be deep or huge.
 *
 * The pure helpers below (`noteDocPlainText`, `noteDocToMarkdown`, `normaliseNoteDoc`,
 * `parseNoteDoc`) are the only readers of the format outside an editor.
 */

/** The marks a run of text can carry, in the order they are written. */
export const NOTE_MARK_TYPES = ['bold', 'italic', 'highlight'] as const;
export const NoteMarkType = z.enum(NOTE_MARK_TYPES);
export type NoteMarkType = z.infer<typeof NoteMarkType>;

export const NOTE_DOC_LIMITS = {
  /** The serialised document, in UTF-16 code units (`24 §5` P116's `bodyRichChars`). */
  serialisedChars: 100_000,
  /** Top-level blocks: paragraphs and lists. */
  blocks: 2_000,
  /** Items in one bullet list. */
  listItems: 1_000,
  /** Text runs in one paragraph. */
  runsPerParagraph: 1_000,
} as const;

export const NoteMark = z.strictObject({ type: NoteMarkType });
export type NoteMark = z.infer<typeof NoteMark>;

/** A run of text. A line break is a new block, never a character inside a run. */
export const NoteText = z.strictObject({
  type: z.literal('text'),
  text: z
    .string()
    .min(1)
    .regex(/^[^\r\n]*$/, 'a text run holds no line break'),
  marks: z
    .array(NoteMark)
    .max(NOTE_MARK_TYPES.length)
    .refine((marks) => new Set(marks.map((m) => m.type)).size === marks.length, {
      message: 'a mark appears once per run',
    })
    .optional(),
});
export type NoteText = z.infer<typeof NoteText>;

export const NoteParagraph = z.strictObject({
  type: z.literal('paragraph'),
  content: z.array(NoteText).max(NOTE_DOC_LIMITS.runsPerParagraph).optional(),
});
export type NoteParagraph = z.infer<typeof NoteParagraph>;

export const NoteListItem = z.strictObject({
  type: z.literal('list_item'),
  content: z.tuple([NoteParagraph]),
});
export type NoteListItem = z.infer<typeof NoteListItem>;

export const NoteBulletList = z.strictObject({
  type: z.literal('bullet_list'),
  content: z.array(NoteListItem).min(1).max(NOTE_DOC_LIMITS.listItems),
});
export type NoteBulletList = z.infer<typeof NoteBulletList>;

export const NoteBlock = z.discriminatedUnion('type', [NoteParagraph, NoteBulletList]);
export type NoteBlock = z.infer<typeof NoteBlock>;

export const NoteDoc = z
  .strictObject({
    type: z.literal('doc'),
    content: z.array(NoteBlock).min(1).max(NOTE_DOC_LIMITS.blocks),
  })
  .refine((doc) => JSON.stringify(doc).length <= NOTE_DOC_LIMITS.serialisedChars, {
    message: `the document is larger than ${NOTE_DOC_LIMITS.serialisedChars} characters`,
  });
export type NoteDoc = z.infer<typeof NoteDoc>;

/** A note with nothing written: one empty paragraph (ProseMirror's empty `doc`). */
export const EMPTY_NOTE_DOC: NoteDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

/** The text blocks in reading order: a paragraph, or one list item's paragraph. */
export function noteDocLines(
  doc: NoteDoc,
): { readonly bullet: boolean; readonly runs: readonly NoteText[] }[] {
  const lines: { bullet: boolean; runs: readonly NoteText[] }[] = [];
  for (const block of doc.content) {
    if (block.type === 'paragraph') {
      lines.push({ bullet: false, runs: block.content ?? [] });
    } else {
      for (const item of block.content)
        lines.push({ bullet: true, runs: item.content[0].content ?? [] });
    }
  }
  return lines;
}

/**
 * The plain text of a note: one line per paragraph or list item, marks dropped. This is
 * what the client sends as `bodyPlain` — what search indexes and a list row previews.
 */
export function noteDocPlainText(doc: NoteDoc): string {
  return noteDocLines(doc)
    .map((line) => line.runs.map((r) => r.text).join(''))
    .join('\n');
}

const MARKDOWN_DELIMITER: Record<NoteMarkType, string> = {
  bold: '**',
  italic: '_',
  // Not CommonMark: the `==mark==` extension (Obsidian, markdown-it-mark, Pandoc's
  // `+mark`). A reader without it shows the equals signs, and loses nothing.
  highlight: '==',
};

/** Characters that would start Markdown syntax inside a line. */
const INLINE_SPECIAL = /[\\`*_=[\]<>~|]/g;

function escapeInline(text: string): string {
  return text.replace(INLINE_SPECIAL, (ch) => `\\${ch}`);
}

/** A line that would read as a heading, quote, list or rule is escaped at its start. */
function escapeLineStart(line: string): string {
  if (/^(#{1,6}(\s|$)|>|[-+*](\s|$)|\d{1,9}[.)](\s|$))/.test(line)) {
    const digits = /^\d+/.exec(line);
    if (digits !== null) return `${digits[0]}\\${line.slice(digits[0].length)}`;
    return `\\${line}`;
  }
  return line;
}

function sortedMarks(run: NoteText): NoteMarkType[] {
  const present = new Set((run.marks ?? []).map((m) => m.type));
  return NOTE_MARK_TYPES.filter((m) => present.has(m));
}

/**
 * One line's runs as Markdown. Marks open and close as a stack, so `**a _b_**` stays
 * nested instead of `**a****_b_**`; whitespace at a run's edge stays outside the
 * delimiters, because CommonMark does not read `** x**` as bold.
 */
function runsToMarkdown(runs: readonly NoteText[]): string {
  let out = '';
  const open: NoteMarkType[] = [];
  const closeTo = (depth: number): void => {
    while (open.length > depth) {
      const mark = open.pop();
      if (mark !== undefined) out += MARKDOWN_DELIMITER[mark];
    }
  };
  for (const run of runs) {
    const marks = sortedMarks(run);
    const lead = /^\s*/.exec(run.text)?.[0] ?? '';
    const core = run.text.slice(lead.length).trimEnd();
    const trail = run.text.slice(lead.length + core.length);
    if (lead.length > 0 || core.length === 0) {
      // Space at the edge of a run stays outside every delimiter.
      closeTo(0);
    } else {
      let keep = 0;
      while (keep < open.length && marks.includes(open[keep] as NoteMarkType)) keep++;
      closeTo(keep);
    }
    out += lead;
    if (core.length === 0) continue;
    for (const mark of marks) {
      if (!open.includes(mark)) {
        out += MARKDOWN_DELIMITER[mark];
        open.push(mark);
      }
    }
    out += escapeInline(core);
    if (trail.length > 0) {
      closeTo(0);
      out += trail;
    }
  }
  closeTo(0);
  return out;
}

/**
 * The note as Markdown, for export (`03 RV-7`): paragraphs separated by a blank line,
 * a bullet list as `- ` lines, bold `**`, italic `_`, highlight `==`. Markdown syntax
 * typed in the note is escaped, so it exports as the text the learner wrote.
 */
export function noteDocToMarkdown(doc: NoteDoc): string {
  const blocks: string[] = [];
  for (const block of doc.content) {
    if (block.type === 'paragraph') {
      blocks.push(escapeLineStart(runsToMarkdown(block.content ?? [])));
    } else {
      blocks.push(
        block.content
          .map((item) => `- ${escapeLineStart(runsToMarkdown(item.content[0].content ?? []))}`)
          .join('\n'),
      );
    }
  }
  return blocks.join('\n\n');
}

function sameMarks(a: NoteMarkType[], b: NoteMarkType[]): boolean {
  return a.length === b.length && a.every((m, i) => m === b[i]);
}

function textRun(text: string, marks: NoteMarkType[]): NoteText {
  return marks.length === 0
    ? { type: 'text', text }
    : { type: 'text', text, marks: marks.map((type) => ({ type })) };
}

/** Joins neighbouring runs with the same marks and writes the marks in a fixed order. */
export function normaliseRuns(runs: readonly NoteText[]): NoteText[] {
  const out: { text: string; marks: NoteMarkType[] }[] = [];
  for (const run of runs) {
    if (run.text.length === 0) continue;
    const marks = sortedMarks(run);
    const last = out[out.length - 1];
    if (last !== undefined && sameMarks(last.marks, marks)) last.text += run.text;
    else out.push({ text: run.text, marks });
  }
  return out.map((r) => textRun(r.text, r.marks));
}

function paragraph(runs: readonly NoteText[]): NoteParagraph {
  const content = normaliseRuns(runs);
  return content.length === 0 ? { type: 'paragraph' } : { type: 'paragraph', content };
}

/**
 * The canonical form ProseMirror itself would write: neighbouring runs with the same
 * marks joined, marks in `NOTE_MARK_TYPES` order, no empty `content`, neighbouring
 * bullet lists joined into one. Idempotent; two documents that read the same compare
 * equal after it.
 */
export function normaliseNoteDoc(doc: NoteDoc): NoteDoc {
  const content: NoteBlock[] = [];
  for (const block of doc.content) {
    if (block.type === 'paragraph') {
      content.push(paragraph(block.content ?? []));
      continue;
    }
    const items: NoteListItem[] = block.content.map((item) => ({
      type: 'list_item',
      content: [paragraph(item.content[0].content ?? [])],
    }));
    const last = content[content.length - 1];
    if (last?.type === 'bullet_list') last.content.push(...items);
    else content.push({ type: 'bullet_list', content: items });
  }
  return { type: 'doc', content };
}

/**
 * A stored body as a document. A body that is not one — `06 §7.6`'s column default
 * `{}`, or anything written before DBQ14 was decided — reads as an empty note rather
 * than failing the screen; its `bodyPlain` is still there for the caller to show.
 */
export function parseNoteDoc(value: unknown): NoteDoc | null {
  const parsed = NoteDoc.safeParse(value);
  return parsed.success ? normaliseNoteDoc(parsed.data) : null;
}
