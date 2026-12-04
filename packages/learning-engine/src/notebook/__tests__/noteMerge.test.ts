import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_NOTE,
  canonical,
  mergeNoteEdit,
  normaliseLinks,
  noteDeleted,
  noteVersion,
  type NoteBody,
  type NoteEdit,
  type NoteState,
} from '../noteMerge.js';

const body = (plain: string): NoteBody => ({
  rich: { type: 'doc', content: [{ type: 'text', text: plain }] },
  plain,
});

const T0 = Date.UTC(2026, 11, 4, 10, 0, 0);
const min = (n: number): number => T0 + n * 60_000;

function create(at: number, set: NoteEdit['set'] = {}): NoteState {
  return mergeNoteEdit(null, { at, base: null, set }).state;
}

describe('mergeNoteEdit — creating', () => {
  it('sets every content field at the edit time, defaults where not sent', () => {
    const m = mergeNoteEdit(null, { at: min(0), base: null, set: { title: 'Tense' } });
    expect(m.state.values).toEqual({ ...EMPTY_NOTE, title: 'Tense' });
    expect(m.applied).toEqual(['title', 'body', 'folderId', 'pinned', 'links']);
    expect(m.superseded).toEqual([]);
    expect(m.losingBody).toBeNull();
    expect(noteVersion(m.state.clocks)).toBe(min(0));
    expect(noteDeleted(m.state.clocks)).toBe(false);
  });
});

describe('mergeNoteEdit — field-level last-writer-wins', () => {
  it('keeps both devices’ edits when they touch different fields', () => {
    const n = create(min(0), { title: 'a', body: body('x') });
    // Device A renames at 5; device B, still on version 0, edits the body at 3.
    const a = mergeNoteEdit(n, { at: min(5), base: min(0), set: { title: 'renamed' } });
    const b = mergeNoteEdit(a.state, { at: min(3), base: min(0), set: { body: body('y') } });
    expect(b.state.values.title).toBe('renamed');
    expect(b.state.values.body).toEqual(body('y'));
    expect(b.superseded).toEqual([]);
    expect(b.losingBody).toBeNull();
    expect(noteVersion(b.state.clocks)).toBe(min(5));
  });

  it('an older edit to the same field loses, and a losing body is returned to keep', () => {
    const n = create(min(0), { body: body('x') });
    const newer = mergeNoteEdit(n, { at: min(5), base: min(0), set: { body: body('new') } });
    const older = mergeNoteEdit(newer.state, {
      at: min(3),
      base: min(0),
      set: { body: body('old'), pinned: true },
    });
    expect(older.state.values.body).toEqual(body('new'));
    expect(older.state.values.pinned).toBe(true);
    expect(older.applied).toEqual(['pinned']);
    expect(older.superseded).toEqual(['body']);
    expect(older.losingBody).toEqual(body('old'));
  });

  it('a later edit made without seeing the stored body keeps the stored one', () => {
    const n = create(min(0), { body: body('x') });
    const a = mergeNoteEdit(n, { at: min(3), base: min(0), set: { body: body('from A') } });
    const b = mergeNoteEdit(a.state, { at: min(5), base: min(0), set: { body: body('from B') } });
    expect(b.state.values.body).toEqual(body('from B'));
    expect(b.losingBody).toEqual(body('from A'));
  });

  it('a later edit that had seen the stored body is a plain edit, nothing kept', () => {
    const n = create(min(0), { body: body('x') });
    const a = mergeNoteEdit(n, { at: min(3), base: min(0), set: { body: body('1') } });
    const b = mergeNoteEdit(a.state, { at: min(5), base: min(3), set: { body: body('2') } });
    expect(b.losingBody).toBeNull();
    expect(b.state.values.body).toEqual(body('2'));
  });

  it('a later edit that writes the same body keeps nothing', () => {
    const n = create(min(0), { body: body('x') });
    const b = mergeNoteEdit(n, { at: min(5), base: null, set: { body: body('x') } });
    expect(b.losingBody).toBeNull();
    expect(b.applied).toEqual(['body']);
  });

  it('a replay changes nothing and reports nothing', () => {
    const n = create(min(0));
    const edit: NoteEdit = { at: min(2), base: min(0), set: { title: 't', body: body('b') } };
    const once = mergeNoteEdit(n, edit);
    const twice = mergeNoteEdit(once.state, edit);
    expect(twice.state).toEqual(once.state);
    expect(twice.applied).toEqual([]);
    expect(twice.superseded).toEqual([]);
    expect(twice.losingBody).toBeNull();
  });

  it('breaks an exact tie by value, the same way in either order', () => {
    const n = create(min(0));
    const x: NoteEdit = { at: min(1), base: min(0), set: { title: 'apple' } };
    const y: NoteEdit = { at: min(1), base: min(0), set: { title: 'banana' } };
    const xy = mergeNoteEdit(mergeNoteEdit(n, x).state, y).state;
    const yx = mergeNoteEdit(mergeNoteEdit(n, y).state, x).state;
    expect(xy).toEqual(yx);
    expect(xy.values.title).toBe('banana');
  });

  it('treats links as a set', () => {
    const w = { entityType: 'word', entityId: '00000000-0000-4000-8000-000000000001' };
    const l = { entityType: 'lesson', entityId: '00000000-0000-4000-8000-000000000002' };
    const n = create(min(0), { links: [w, l, w] });
    expect(n.values.links).toEqual([l, w]);
    const again = mergeNoteEdit(n, { at: min(0), base: min(0), set: { links: [l, w] } });
    expect(again.applied).toEqual([]);
    expect(again.superseded).toEqual([]);
  });

  it('ignores a field sent as undefined', () => {
    const n = create(min(0), { title: 'keep' });
    const m = mergeNoteEdit(n, { at: min(1), base: min(0), set: { title: undefined } });
    expect(m.applied).toEqual([]);
    expect(m.state.values.title).toBe('keep');
  });
});

describe('mergeNoteEdit — delete', () => {
  it('a delete later than every edit deletes', () => {
    const n = create(min(0));
    const d = mergeNoteEdit(n, { at: min(2), base: min(0), set: {}, delete: true });
    expect(d.applied).toEqual(['deleted']);
    expect(noteDeleted(d.state.clocks)).toBe(true);
    expect(noteVersion(d.state.clocks)).toBe(min(2));
  });

  it('an edit older than the delete leaves the note deleted', () => {
    const n = create(min(0));
    const d = mergeNoteEdit(n, { at: min(5), base: min(0), set: {}, delete: true });
    const e = mergeNoteEdit(d.state, { at: min(3), base: min(0), set: { title: 'late' } });
    expect(noteDeleted(e.state.clocks)).toBe(true);
    expect(e.state.values.title).toBe('late');
  });

  it('an edit newer than the delete brings the note back', () => {
    const n = create(min(0));
    const d = mergeNoteEdit(n, { at: min(2), base: min(0), set: {}, delete: true });
    const e = mergeNoteEdit(d.state, { at: min(4), base: min(0), set: { title: 'kept' } });
    expect(noteDeleted(e.state.clocks)).toBe(false);
  });

  it('an older delete is superseded by a newer one, and a replay is silent', () => {
    const n = create(min(0));
    const d = mergeNoteEdit(n, { at: min(5), base: min(0), set: {}, delete: true });
    const older = mergeNoteEdit(d.state, { at: min(4), base: null, set: {}, delete: true });
    expect(older.superseded).toEqual(['deleted']);
    const replay = mergeNoteEdit(d.state, { at: min(5), base: null, set: {}, delete: true });
    expect(replay.applied).toEqual([]);
    expect(replay.superseded).toEqual([]);
  });

  it('no clocks at all is version −∞ and not deleted', () => {
    expect(noteVersion({})).toBe(Number.NEGATIVE_INFINITY);
    expect(noteDeleted({})).toBe(false);
  });
});

describe('canonical / normaliseLinks', () => {
  it('ignores key order and undefined members', () => {
    expect(canonical({ a: 1, b: [1, { d: 2, c: 3 }] })).toBe(
      canonical({ b: [1, { c: 3, d: 2 }], a: 1, z: undefined }),
    );
    expect(canonical(undefined)).toBe('null');
    expect(canonical(null)).toBe('null');
  });

  it('drops duplicate links', () => {
    const a = { entityType: 'skill', entityId: '00000000-0000-4000-8000-000000000003' };
    expect(normaliseLinks([a, { ...a }])).toEqual([a]);
  });
});

// --- properties (`11 §8.2` style: what example tests miss) -------------------------

const titleArb = fc.option(fc.constantFrom('a', 'b', 'c'), { nil: null });
const bodyArb = fc.constantFrom('p', 'q', 'r').map(body);
const editArb: fc.Arbitrary<NoteEdit> = fc.record({
  at: fc.integer({ min: 1, max: 20 }).map(min),
  base: fc.option(fc.integer({ min: 0, max: 20 }).map(min), { nil: null }),
  set: fc.record(
    {
      title: titleArb,
      body: bodyArb,
      pinned: fc.boolean(),
      folderId: fc.option(fc.constantFrom('f1', 'f2'), { nil: null }),
    },
    { requiredKeys: [] },
  ),
  delete: fc.boolean(),
});

function applyAll(start: NoteState, edits: readonly NoteEdit[]): NoteState {
  return edits.reduce((s, e) => mergeNoteEdit(s, e).state, start);
}

describe('mergeNoteEdit properties', () => {
  it('converges: the same edits in any order give the same note', () => {
    fc.assert(
      fc.property(fc.array(editArb, { maxLength: 6 }), fc.func(fc.integer()), (edits, rank) => {
        const start = create(min(0), { title: 'seed', body: body('seed') });
        const shuffled = [...edits].sort((a, b) => rank(a) - rank(b));
        const a = applyAll(start, edits);
        const b = applyAll(start, shuffled);
        expect(canonical(a)).toBe(canonical(b));
        expect(noteDeleted(a.clocks)).toBe(noteDeleted(b.clocks));
      }),
    );
  });

  it('is idempotent: replaying any edit changes nothing', () => {
    fc.assert(
      fc.property(fc.array(editArb, { minLength: 1, maxLength: 6 }), (edits) => {
        const start = create(min(0));
        const s = applyAll(start, edits);
        for (const e of edits) {
          const again = mergeNoteEdit(s, e);
          expect(canonical(again.state)).toBe(canonical(s));
          expect(again.applied).toEqual([]);
        }
      }),
    );
  });

  it('never loses a body: two concurrent bodies end up one in the note, one kept', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        fc.boolean(),
        (ta, tb, aFirst) => {
          const start = create(min(0), { body: body('seed') });
          const a: NoteEdit = { at: min(ta), base: min(0), set: { body: body('A') } };
          const b: NoteEdit = { at: min(tb), base: min(0), set: { body: body('B') } };
          const [first, second] = aFirst ? [a, b] : [b, a];
          const m1 = mergeNoteEdit(start, first);
          const m2 = mergeNoteEdit(m1.state, second);
          const kept = [m1.losingBody, m2.losingBody, m2.state.values.body]
            .filter((x): x is NoteBody => x !== null)
            .map((x) => x.plain);
          expect(kept).toContain('A');
          expect(kept).toContain('B');
        },
      ),
    );
  });

  it('the version never goes down', () => {
    fc.assert(
      fc.property(fc.array(editArb, { maxLength: 8 }), (edits) => {
        let s = create(min(0));
        for (const e of edits) {
          const next = mergeNoteEdit(s, e).state;
          expect(noteVersion(next.clocks)).toBeGreaterThanOrEqual(noteVersion(s.clocks));
          s = next;
        }
      }),
    );
  });
});
