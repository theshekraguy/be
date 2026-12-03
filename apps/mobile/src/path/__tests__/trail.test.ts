import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { LESSON_NODE_ESTIMATE, nodeRadius, pathRows, zigZagOffset } from '../rows';
import { TRAIL_CLEARANCE, TRAIL_DOT, TRAIL_STEP, linkDots, rowTrail, type Link } from '../trail';

const H = LESSON_NODE_ESTIMATE;

function link(fromIndex: number, toIndex: number, fromR = 32, toR = 32): Link {
  return {
    fromX: zigZagOffset(fromIndex),
    toX: zigZagOffset(toIndex),
    fromRadius: fromR,
    toRadius: toR,
  };
}

describe('linkDots', () => {
  it('keeps every dot off both discs, with clear water around them', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 30 }),
        fc.constantFrom(32, 40),
        fc.constantFrom(32, 40),
        (i, r1, r2) => {
          const l = link(i, i + 1, r1, r2);
          for (const d of linkDots(l, H)) {
            const toUpper = Math.hypot(d.x - l.fromX, d.y - H / 2);
            const toLower = Math.hypot(d.x - l.toX, d.y - H * 1.5);
            expect(toUpper).toBeGreaterThanOrEqual(r1 + TRAIL_CLEARANCE);
            expect(toLower).toBeGreaterThanOrEqual(r2 + TRAIL_CLEARANCE);
          }
        },
      ),
    );
  });

  it('spaces dots evenly and draws at least one between two nodes', () => {
    const dots = linkDots(link(0, 1, 40, 32), H);
    expect(dots.length).toBeGreaterThan(0);
    for (let i = 1; i < dots.length; i++) {
      const a = dots[i - 1]!;
      const b = dots[i]!;
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(TRAIL_STEP, 6);
    }
  });
});

describe('rowTrail', () => {
  it('splits one link across two rows with no gap and no repeat at the boundary', () => {
    const l = link(2, 3, 32, 40);
    const upper = rowTrail(null, l, H);
    const lower = rowTrail(l, null, H).map((p) => ({ x: p.x, y: p.y + H }));
    const all = [...upper, ...lower];
    expect(all).toEqual(linkDots(l, H));
    for (const p of [...upper, ...rowTrail(l, null, H)]) {
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThan(H);
    }
  });

  it('draws nothing without neighbours', () => {
    expect(rowTrail(null, null, H)).toEqual([]);
    expect(TRAIL_DOT).toBeGreaterThan(0);
  });
});

describe('pathRows links', () => {
  it('links lessons inside a unit, breaks at the unit banner, and marks walked links done', () => {
    const copy = createTranslator('bn', false);
    const rows = pathRows(
      [
        {
          id: 'u1',
          ordinal: 1,
          cefr: 'A1',
          title: null,
          lessons: [
            { id: 'a', status: 'complete', title: null },
            { id: 'b', status: 'complete', title: null },
            { id: 'c', status: 'current', title: null },
          ],
        },
        {
          id: 'u2',
          ordinal: 2,
          cefr: 'A1',
          title: null,
          lessons: [{ id: 'd', status: 'locked', title: null }],
        },
      ],
      copy,
    );
    const lessons = rows.flatMap((row) => (row.kind === 'lesson-node' ? [row] : []));
    const [a, b, c, d] = lessons;
    expect(a?.incoming).toBeNull();
    expect(a?.outgoing?.done).toBe(true);
    expect(b?.outgoing?.done).toBe(false);
    expect(c?.incoming?.toRadius).toBe(nodeRadius('current'));
    expect(c?.outgoing).toBeNull();
    expect(d?.incoming).toBeNull();
    expect(b?.incoming).toEqual(a?.outgoing);
  });
});
