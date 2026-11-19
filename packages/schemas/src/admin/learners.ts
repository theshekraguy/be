import { z } from 'zod';
import { IsoDateTime, Uuid } from '../common/primitives.js';
import { Band } from '../auth/authRefs.js';

/**
 * Learner support — `20 §5.3` screen 3, `03 AD-4`, T-073, AQ25. READ-ONLY in this
 * slice: find a learner and see where they stand. Granting a comp and repairing a
 * stuck state are later, separately specified, audited mutations.
 *
 * Privacy: support and admin roles only; every search and every view is audited; a
 * search result shows a MASKED email, the detail view the full one.
 */

/**
 * `POST /v1/admin/learners/search` `{ q }`: a UUID matches the id, an `@` the email, else a
 * username prefix. A body, not a query string, so an email never sits in a URL (AQ25).
 */
export const LearnerSearchQuery = z.object({
  q: z.string().trim().min(2).max(254),
});
export type LearnerSearchQuery = z.infer<typeof LearnerSearchQuery>;

export const LearnerStatus = z.enum(['active', 'suspended', 'deleted']);

export const LearnerSearchHit = z.object({
  id: Uuid,
  displayName: z.string(),
  username: z.string().nullable(),
  /** `a***@example.com` — enough to confirm "is this you?", not enough to harvest. */
  emailMasked: z.string().nullable(),
  isGuest: z.boolean(),
  status: LearnerStatus,
  createdAt: IsoDateTime,
  lastActiveAt: IsoDateTime.nullable(),
});
export type LearnerSearchHit = z.infer<typeof LearnerSearchHit>;

export const LearnerSearchResponse = z.object({
  /** At most 20. A search is for finding one person, not for browsing everyone. */
  data: z.array(LearnerSearchHit).max(20),
});
export type LearnerSearchResponse = z.infer<typeof LearnerSearchResponse>;

/** `GET /v1/admin/learners/{id}`: where the learner stands, for a support conversation. */
export const LearnerDetail = z.object({
  id: Uuid,
  displayName: z.string(),
  username: z.string().nullable(),
  email: z.string().nullable(),
  isGuest: z.boolean(),
  status: LearnerStatus,
  createdAt: IsoDateTime,
  lastActiveAt: IsoDateTime.nullable(),
  level: z.object({ band: Band, subLevel: z.number().int().min(1).max(5) }),
  totals: z.object({
    xp: z.number().int().min(0),
    pearls: z.number().int().min(0),
    lessonsCompleted: z.number().int().min(0),
    openMistakes: z.number().int().min(0),
  }),
  streak: z.object({
    current: z.number().int().min(0),
    longest: z.number().int().min(0),
    lastActiveDate: z.string().nullable(),
  }),
  forest: z.object({
    trees: z.number().int().min(0),
    maturedWords: z.number().int().min(0),
  }),
});
export type LearnerDetail = z.infer<typeof LearnerDetail>;
