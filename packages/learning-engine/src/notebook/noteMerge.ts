/**
 * The Notebook's sync rule — `05 §8.3`: "Last-write-wins per note at the **field**
 * level, with the loser's text preserved in `note_revisions`". T-047a, P115.
 *
 * Each field is a last-writer-wins register: its value carries the client time of the
 * edit that set it (its clock), and an edit takes a field only when its time is later.
 * An exact tie goes to the larger value by canonical serialisation, so the result does
 * not depend on the order edits arrive in. That is what lets the server and an offline
 * device apply the same edits in any order and land on the same note.
 *
 * Two things are not plain registers:
 *
 * - **The body keeps its loser.** When an edit's body loses to a later one, or wins over
 *   a body this device never saw (stored clock after the edit's `base`), the body that
 *   gave way is returned as `losingBody` for ring 2 to keep in `note_revisions`.
 * - **Delete is a clock, not a value.** A note stands deleted while its delete is later
 *   than every edit to its content. An edit made later than the delete — on a device
 *   that had not heard of it — brings the note back with that edit, rather than losing
 *   the learner's newer work (`TODO(spec)`, P115).
 *
 * Pure: times are epoch milliseconds handed in; nothing here reads a clock.
 */

/** The content fields, each resolved on its own. */
export const NOTE_CONTENT_FIELDS = ['title', 'body', 'folderId', 'pinned', 'links'] as const;
export type NoteContentField = (typeof NOTE_CONTENT_FIELDS)[number];

/** Every field with a clock — the content fields and the soft delete. */
export const NOTE_CLOCK_FIELDS = [...NOTE_CONTENT_FIELDS, 'deleted'] as const;
export type NoteClockField = (typeof NOTE_CLOCK_FIELDS)[number];

/** `bodyRich` and `bodyPlain` travel together: one is a rendering of the other. */
export interface NoteBody {
  readonly rich: Readonly<Record<string, unknown>>;
  readonly plain: string;
}

export interface NoteLinkRef {
  readonly entityType: string;
  readonly entityId: string;
}

export interface NoteValues {
  readonly title: string | null;
  readonly body: NoteBody;
  readonly folderId: string | null;
  readonly pinned: boolean;
  readonly links: readonly NoteLinkRef[];
}

/** Epoch ms of the client edit that set each field. Missing = never set. */
export type NoteClocks = Readonly<Partial<Record<NoteClockField, number>>>;

export interface NoteState {
  readonly values: NoteValues;
  readonly clocks: NoteClocks;
}

export interface NoteEdit {
  /** When the learner made the edit (client clock, epoch ms). */
  readonly at: number;
  /** The note version this device last had (`noteVersion`), or null if none. */
  readonly base: number | null;
  /** Only the fields this edit changed. */
  readonly set: Partial<NoteValues>;
  /** A soft delete at `at`. */
  readonly delete?: boolean;
}

export interface NoteMerge {
  readonly state: NoteState;
  /** The fields this edit set. */
  readonly applied: readonly NoteClockField[];
  /** The fields this edit sent but a later edit already holds. */
  readonly superseded: readonly NoteClockField[];
  /** A body that gave way and must be kept (`05 §8.3`), or null. */
  readonly losingBody: NoteBody | null;
}

/** A new note's values before its first edit is applied. */
export const EMPTY_NOTE: NoteValues = {
  title: null,
  body: { rich: {}, plain: '' },
  folderId: null,
  pinned: false,
  links: [],
};

/**
 * Applies one edit. `current` is null for a note the server has not seen; its first
 * edit sets every content field at `at`, so a later field-by-field comparison always
 * has a clock to compare against.
 */
export function mergeNoteEdit(current: NoteState | null, edit: NoteEdit): NoteMerge {
  const base: NoteState = current ?? {
    values: EMPTY_NOTE,
    clocks: Object.fromEntries(NOTE_CONTENT_FIELDS.map((f) => [f, Number.NEGATIVE_INFINITY])),
  };
  const sent: Partial<Record<NoteContentField, unknown>> =
    current === null ? { ...EMPTY_NOTE, ...edit.set } : edit.set;

  const values: Record<NoteContentField, unknown> = { ...base.values };
  const clocks: Partial<Record<NoteClockField, number>> = { ...base.clocks };
  const applied: NoteClockField[] = [];
  const superseded: NoteClockField[] = [];
  let losingBody: NoteBody | null = null;

  for (const field of NOTE_CONTENT_FIELDS) {
    if (!(field in sent) || sent[field] === undefined) continue;
    const incoming = normalise(field, sent[field]);
    const storedClock = base.clocks[field] ?? Number.NEGATIVE_INFINITY;
    const stored = base.values[field];
    const wins = beats(edit.at, incoming, storedClock, stored);

    if (wins) {
      values[field] = incoming;
      clocks[field] = edit.at;
      applied.push(field);
      // The stored body gives way to an edit made without having seen it.
      if (
        field === 'body' &&
        current !== null &&
        storedClock > (edit.base ?? Number.NEGATIVE_INFINITY) &&
        canonical(stored) !== canonical(incoming)
      ) {
        losingBody = stored as NoteBody;
      }
    } else if (canonical(stored) !== canonical(incoming)) {
      // A replay of the edit that set the field, or the same value sent again, is not
      // a loss; a different value under a later clock is.
      superseded.push(field);
      if (field === 'body') losingBody = incoming as NoteBody;
    }
  }

  if (edit.delete === true) {
    const storedDelete = base.clocks.deleted ?? Number.NEGATIVE_INFINITY;
    if (edit.at > storedDelete) {
      clocks.deleted = edit.at;
      applied.push('deleted');
    } else if (edit.at < storedDelete) {
      superseded.push('deleted');
    }
  }

  return {
    state: { values: values as unknown as NoteValues, clocks },
    applied,
    superseded,
    losingBody,
  };
}

/** A note stands deleted while its delete is later than every content edit. */
export function noteDeleted(clocks: NoteClocks): boolean {
  const deletedAt = clocks.deleted;
  if (deletedAt === undefined) return false;
  return NOTE_CONTENT_FIELDS.every((f) => (clocks[f] ?? Number.NEGATIVE_INFINITY) < deletedAt);
}

/**
 * The note's version: the newest clock over every field. It is what a device sends
 * back as its next edit's `base`, and what `notes.client_updated_at` stores.
 */
export function noteVersion(clocks: NoteClocks): number {
  let max = Number.NEGATIVE_INFINITY;
  for (const f of NOTE_CLOCK_FIELDS) {
    const c = clocks[f];
    if (c !== undefined && c > max) max = c;
  }
  return max;
}

/** Links are a set: duplicates dropped, in a fixed order, so equal sets compare equal. */
export function normaliseLinks(links: readonly NoteLinkRef[]): NoteLinkRef[] {
  const seen = new Map<string, NoteLinkRef>();
  for (const l of links) {
    const key = `${l.entityType}\u0000${l.entityId}`;
    if (!seen.has(key)) seen.set(key, { entityType: l.entityType, entityId: l.entityId });
  }
  return [...seen.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, l]) => l);
}

function normalise(field: NoteContentField, value: unknown): unknown {
  return field === 'links' ? normaliseLinks(value as readonly NoteLinkRef[]) : value;
}

/** Later clock wins; an exact tie goes to the larger canonical value. */
function beats(at: number, incoming: unknown, storedAt: number, stored: unknown): boolean {
  if (at !== storedAt) return at > storedAt;
  return canonical(incoming) > canonical(stored);
}

/** JSON with object keys sorted, so `{a,b}` and `{b,a}` are the same value. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}
