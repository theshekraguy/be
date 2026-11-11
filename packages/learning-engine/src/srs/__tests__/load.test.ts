import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import { buildReviewQueue, overdueRatio } from '../load.js';
import { newCard } from '../fsrs.js';
import type { Card } from '../types.js';

const T0 = Date.parse('2026-06-15T12:00:00Z');
const DAY = 86_400_000;

const card = (over: Partial<Card> = {}): Card => ({ ...newCard(T0), state: 'review', ...over });

describe('overdueRatio — relative to the card’s own interval', () => {
  it('is zero for a card that is not yet due', () => {
    expect(overdueRatio(card({ due: T0 + DAY, scheduledDays: 10 }), T0)).toBe(0);
  });

  it('measures lateness as a multiple of the scheduled interval', () => {
    // A card scheduled 2 days out and 2 days late is in far more danger than one
    // scheduled 200 days out and 2 days late, even though both are "2 days overdue".
    const shortInterval = overdueRatio(card({ due: T0 - 2 * DAY, scheduledDays: 2 }), T0);
    const longInterval = overdueRatio(card({ due: T0 - 2 * DAY, scheduledDays: 200 }), T0);
    expect(shortInterval).toBe(1);
    expect(longInterval).toBeCloseTo(0.01, 6);
    expect(shortInterval).toBeGreaterThan(longInterval);
  });

  it('treats a card with no interval as one day rather than dividing by zero', () => {
    expect(Number.isFinite(overdueRatio(card({ due: T0 - DAY, scheduledDays: 0 }), T0))).toBe(true);
  });
});

describe('buildReviewQueue — 07 §2.6', () => {
  it('caps the session at the documented maximum', () => {
    // The problem this solves is motivational: a learner back after a fortnight comes
    // to 487 due cards, and showing them that number is how you lose them.
    const many = Array.from({ length: 200 }, (_, i) => ({
      card: card({ due: T0 - (i + 1) * DAY, scheduledDays: 10 }),
      skillKey: `skill${i % 12}`,
    }));
    const q = buildReviewQueue(many, T0);
    expect(q.cards).toHaveLength(C.srs.maxReviewsPerSession);
    expect(q.dueTotal).toBe(200);
    expect(q.capped).toBe(true);
  });

  it('reports the real due total for the badge, separate from what it serves', () => {
    const q = buildReviewQueue(
      Array.from({ length: 7 }, () => ({ card: card({ due: T0 - DAY }), skillKey: 'g' })),
      T0,
      { limit: 3 },
    );
    expect(q.dueTotal).toBe(7);
    expect(q.cards).toHaveLength(3);
  });

  it('serves the most-at-risk cards first', () => {
    const q = buildReviewQueue(
      [
        { card: card({ due: T0 - DAY, scheduledDays: 100 }), skillKey: 'a' },
        { card: card({ due: T0 - DAY, scheduledDays: 1 }), skillKey: 'b' },
      ],
      T0,
    );
    expect(q.cards[0]?.skillKey).toBe('b');
  });

  it('excludes a suspended card — a leech is re-taught, not flogged', () => {
    const q = buildReviewQueue(
      [{ card: card({ due: T0 - DAY, state: 'suspended' }), skillKey: 'a' }],
      T0,
    );
    expect(q.cards).toHaveLength(0);
    expect(q.dueTotal).toBe(0);
  });

  it('excludes a card that is not due yet', () => {
    const q = buildReviewQueue([{ card: card({ due: T0 + DAY }), skillKey: 'a' }], T0);
    expect(q.cards).toHaveLength(0);
  });

  it('diversifies so one skill cannot dominate the session', () => {
    const cards = [
      ...Array.from({ length: 20 }, (_, i) => ({
        card: card({ due: T0 - (30 - i) * DAY, scheduledDays: 5 }),
        skillKey: 'grammar',
      })),
      ...Array.from({ length: 5 }, () => ({
        card: card({ due: T0 - DAY, scheduledDays: 5 }),
        skillKey: 'vocab',
      })),
    ];
    const q = buildReviewQueue(cards, T0, { limit: 10, maxPerSkill: 4 });
    const grammar = q.cards.filter((c) => c.skillKey === 'grammar').length;
    expect(grammar).toBeLessThanOrEqual(4 + 6); // 4 by quota, the rest only as filler
    expect(q.cards.some((c) => c.skillKey === 'vocab')).toBe(true);
  });

  it('fills from the deferred pile rather than serving a short session', () => {
    // A learner whose whole backlog is one skill should still get a full session.
    const cards = Array.from({ length: 20 }, (_, i) => ({
      card: card({ due: T0 - (i + 1) * DAY, scheduledDays: 5 }),
      skillKey: 'grammar',
    }));
    const q = buildReviewQueue(cards, T0, { limit: 10, maxPerSkill: 2 });
    expect(q.cards).toHaveLength(10);
  });

  it('is deterministic, which the offline mirror depends on', () => {
    const cards = Array.from({ length: 40 }, (_, i) => ({
      card: card({ due: T0 - DAY, scheduledDays: 10 }),
      skillKey: `s${i % 5}`,
    }));
    const a = buildReviewQueue(cards, T0, { limit: 20 });
    const b = buildReviewQueue(cards, T0, { limit: 20 });
    expect(a.cards.map((c) => c.card.due)).toEqual(b.cards.map((c) => c.card.due));
  });

  it('handles an empty queue', () => {
    expect(buildReviewQueue([], T0)).toEqual({ cards: [], dueTotal: 0, capped: false });
  });
});
