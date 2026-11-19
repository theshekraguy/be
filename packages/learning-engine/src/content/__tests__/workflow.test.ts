import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CONTENT_TRANSITIONS,
  canTransition,
  type AdminRole,
  type ContentStatus,
} from '../workflow.js';

const STATUSES: ContentStatus[] = ['draft', 'in_review', 'live', 'archived'];
const ROLES: AdminRole[] = [
  'owner',
  'admin',
  'content_editor',
  'content_reviewer',
  'support',
  'analyst',
  'readonly',
];

describe('canTransition — AQ22, I6', () => {
  it('only a reviewer, an admin or the owner can make content live', () => {
    expect(canTransition(['content_reviewer'], 'in_review', 'live')).toEqual({ ok: true });
    expect(canTransition(['admin'], 'in_review', 'live')).toEqual({ ok: true });
    expect(canTransition(['owner'], 'in_review', 'live')).toEqual({ ok: true });
    expect(canTransition(['content_editor'], 'in_review', 'live')).toEqual({
      ok: false,
      reason: 'role_not_allowed',
    });
  });

  it('never skips review: draft cannot go straight to live, for anyone', () => {
    for (const role of ROLES) {
      expect(canTransition([role], 'draft', 'live')).toEqual({
        ok: false,
        reason: 'no_such_transition',
      });
    }
  });

  it('lets editors move work into and out of review, and only admins archive or revive', () => {
    expect(canTransition(['content_editor'], 'draft', 'in_review').ok).toBe(true);
    expect(canTransition(['content_editor'], 'in_review', 'draft').ok).toBe(true);
    expect(canTransition(['content_reviewer'], 'live', 'archived').ok).toBe(false);
    expect(canTransition(['admin'], 'live', 'archived').ok).toBe(true);
    expect(canTransition(['admin'], 'archived', 'draft').ok).toBe(true);
  });

  it('gives support, analyst and readonly no content moves at all', () => {
    for (const role of ['support', 'analyst', 'readonly'] as const) {
      for (const from of STATUSES) {
        for (const to of STATUSES) expect(canTransition([role], from, to).ok).toBe(false);
      }
    }
  });

  it('allows a move only if it is in the table, and the owner every move in it', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...STATUSES),
        fc.constantFrom(...STATUSES),
        fc.subarray(ROLES),
        (from, to, roles) => {
          const listed = `${from}->${to}` in CONTENT_TRANSITIONS;
          const d = canTransition(roles, from, to);
          if (!listed) expect(d).toEqual({ ok: false, reason: 'no_such_transition' });
          if (listed && roles.includes('owner')) expect(d.ok).toBe(true);
          if (d.ok) expect(listed).toBe(true);
        },
      ),
    );
  });
});
