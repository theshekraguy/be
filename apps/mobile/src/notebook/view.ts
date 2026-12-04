/**
 * What the Notebook screens show, as pure functions (T-047b) — testable without React
 * Native.
 */
import { EMPTY_NOTE_DOC, NOTE_MARK_TYPES, parseNoteDoc, type NoteMarkType } from '@boro/schemas';
import type { BnKey } from '@boro/i18n';
import type { LocalFolder, LocalNote, LocalNoteSummary } from './store';
import { plainDoc, type NoteDraft } from './sync';

/** A row's preview: its text on one line, blank lines dropped. */
export function previewOf(bodyPlain: string): string {
  return bodyPlain
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(' · ');
}

/** The row's heading: its title, or null for "untitled". */
export function headingOf(row: Pick<LocalNoteSummary, 'title'>): string | null {
  return row.title !== null && row.title.trim().length > 0 ? row.title : null;
}

export function folderNameOf(folders: readonly LocalFolder[], id: string | null): string | null {
  if (id === null) return null;
  return folders.find((f) => f.id === id)?.name ?? null;
}

/** What the editor opens with, and whether the body can be edited yet. */
export interface EditorSeed {
  readonly draft: NoteDraft;
  /** False while the note's rich body has not been downloaded: the text shows read-only. */
  readonly bodyEditable: boolean;
}

export function seedOf(note: LocalNote | null): EditorSeed {
  if (note === null)
    return { draft: { title: '', doc: EMPTY_NOTE_DOC, folderId: null }, bodyEditable: true };
  const parsed = note.bodyRich === null ? null : parseNoteDoc(safeJson(note.bodyRich));
  return {
    draft: {
      title: note.title ?? '',
      doc: parsed ?? plainDoc(note.bodyPlain),
      folderId: note.folderId,
    },
    bodyEditable: note.bodyRich !== null,
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** The editor's save status line. */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'too_long';

export function saveStatusKey(status: SaveStatus): BnKey | null {
  switch (status) {
    case 'saving':
      return 'notebook.saving';
    case 'saved':
      return 'notebook.saved';
    case 'failed':
      return 'notebook.saveFailed';
    case 'too_long':
      return 'notebook.tooLong';
    case 'idle':
      return null;
  }
}

/** The toolbar's buttons, in order: the three marks, then the list. */
export const TOOLBAR: readonly (
  { readonly kind: 'mark'; readonly mark: NoteMarkType } | { readonly kind: 'bullet' }
)[] = [...NOTE_MARK_TYPES.map((mark) => ({ kind: 'mark' as const, mark })), { kind: 'bullet' }];

export const MARK_LABEL: Record<NoteMarkType, BnKey> = {
  bold: 'notebook.bold',
  italic: 'notebook.italic',
  highlight: 'notebook.highlight',
};
