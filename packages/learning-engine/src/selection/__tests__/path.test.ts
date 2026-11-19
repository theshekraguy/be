import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pathStatuses } from '../path.js';

describe('pathStatuses — PA-1, P60', () => {
  it('marks done lessons complete, the first undone current, the rest locked', () => {
    const s = pathStatuses([
      { id: 'a', completed: true },
      { id: 'b', completed: false },
      { id: 'c', completed: false },
    ]);
    expect([...s.entries()]).toEqual([
      ['a', 'complete'],
      ['b', 'current'],
      ['c', 'locked'],
    ]);
  });

  it('keeps a lesson done out of order complete, and has no current when all are done', () => {
    expect([
      ...pathStatuses([
        { id: 'a', completed: false },
        { id: 'b', completed: true },
      ]).values(),
    ]).toEqual(['current', 'complete']);
    expect([...pathStatuses([{ id: 'a', completed: true }]).values()]).toEqual(['complete']);
    expect(pathStatuses([]).size).toBe(0);
  });

  it('property: complete iff completed; at most one current, and it is the first undone', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 60 }), (done) => {
        const lessons = done.map((completed, i) => ({ id: `l${i}`, completed }));
        const s = pathStatuses(lessons);
        const firstUndone = done.indexOf(false);
        lessons.forEach((l, i) => {
          const status = s.get(l.id);
          if (l.completed) expect(status).toBe('complete');
          else expect(status).toBe(i === firstUndone ? 'current' : 'locked');
        });
        expect([...s.values()].filter((v) => v === 'current').length).toBe(
          firstUndone === -1 ? 0 : 1,
        );
      }),
    );
  });
});
