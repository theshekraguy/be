/**
 * The content review workflow — `09 §8`, `20 §5.3` screen 4, `05 §16` AQ22.
 *
 * Ring 1, pure. Which status changes exist, and which admin roles may make each one.
 * The one that matters is `in_review → live`: invariant I6 says a human approves every
 * item that reaches a learner, so only a reviewer (or an admin, or the owner) can make
 * something live — the editor who drafted it cannot approve their own work alone.
 */

export type ContentStatus = 'draft' | 'in_review' | 'live' | 'archived';
export type AdminRole =
  'owner' | 'admin' | 'content_editor' | 'content_reviewer' | 'support' | 'analyst' | 'readonly';

type Transition = `${ContentStatus}->${ContentStatus}`;

/** Every allowed move and the roles that may make it. `owner` passes every check. */
export const CONTENT_TRANSITIONS: Readonly<Partial<Record<Transition, readonly AdminRole[]>>> = {
  'draft->in_review': ['content_editor', 'content_reviewer', 'admin'],
  'in_review->draft': ['content_editor', 'content_reviewer', 'admin'],
  'in_review->live': ['content_reviewer', 'admin'],
  'live->archived': ['admin'],
  'archived->draft': ['admin'],
};

export type TransitionDecision =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'no_such_transition' | 'role_not_allowed' };

/** Whether an admin holding `roles` may move content from `from` to `to`. */
export function canTransition(
  roles: readonly AdminRole[],
  from: ContentStatus,
  to: ContentStatus,
): TransitionDecision {
  const allowed = CONTENT_TRANSITIONS[`${from}->${to}`];
  if (allowed === undefined) return { ok: false, reason: 'no_such_transition' };
  if (roles.includes('owner') || roles.some((r) => allowed.includes(r))) return { ok: true };
  return { ok: false, reason: 'role_not_allowed' };
}
