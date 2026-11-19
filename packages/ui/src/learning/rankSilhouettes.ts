/**
 * Placeholder hilsha silhouettes for `RankInsignia`.
 *
 * Commissioned art replaces these (`packages/assets/ranks/`, `04 §1.2.2`).
 * Path data and a viewBox only — no colours. One filled outline per stage,
 * flat, no face and no interior detail. Proportions follow `04 §1.2.2`:
 * 1 slender with short fins, 2 a longer body with the fins filled out,
 * 3 a deep adult, 4 the broadest flank. Stage 4 also carries a gill curve;
 * the component strokes that curve with the gold rim and fills nothing else.
 *
 * The viewBox is the drawing's own grid, the way an icon path is drawn on
 * 24 units. The rendered size comes from the rank-insignia tokens.
 */

export const RANK_VIEWBOX = '0 0 64 64';

export interface RankSilhouette {
  readonly body: string;
  /** Stage 4 only. An open curve at the gill, stroked, never filled. */
  readonly gill?: string;
}

export const RANK_SILHOUETTES: Record<1 | 2 | 3 | 4, RankSilhouette> = {
  // Slender juvenile. The body stays in the middle band; the fins barely leave it.
  1: {
    body: 'M52 32C44 29 30 28 20 29C18 27 16 26 15 26C17 28 18 30 20 31L10 30L13 32L10 34L20 33C18 35 16 38 15 38C18 36 30 36 44 35C48 34 52 33 52 32Z',
  },
  // Longer, and the dorsal and anal fins stand clear of the body.
  2: {
    body: 'M58 32C48 22 32 20 22 22C18 16 14 14 12 14C16 20 18 26 22 28L4 24L10 32L4 40L22 36C18 42 14 48 16 48C22 44 34 44 48 42C54 38 58 34 58 32Z',
  },
  // Full adult: a deep flank, with the fins reaching toward the edges.
  3: {
    body: 'M58 32C46 16 30 10 22 14C16 6 12 4 10 6C14 14 18 22 22 26L4 18L12 32L4 46L22 38C16 50 12 58 14 58C22 52 34 54 48 50C54 42 58 36 58 32Z',
  },
  // Broadest flank — the body itself, not just the fins, fills the square.
  4: {
    body: 'M56 32C40 6 24 2 18 10C12 2 8 2 6 6C10 14 14 22 18 26L2 16L10 32L2 48L18 38C12 54 8 62 12 62C20 58 32 62 46 56C54 46 58 36 56 32Z',
    gill: 'M36 16C32 24 32 40 36 48',
  },
};
