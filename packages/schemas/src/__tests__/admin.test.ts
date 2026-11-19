import { describe, expect, it } from 'vitest';
import {
  AdminContentKind,
  AuditListResponse,
  AuditQuery,
  SetContentStatusRequest,
  SetContentStatusResponse,
} from '../index.js';

const ID = '01932000-0000-7000-8000-000000000001';

describe('admin audit contract (AQ21)', () => {
  it('defaults the page size to 50 and caps it at 100', () => {
    expect(AuditQuery.parse({}).limit).toBe(50);
    expect(AuditQuery.parse({ limit: '100' }).limit).toBe(100);
    expect(AuditQuery.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('accepts exact filters and refuses a non-UUID actor or entity', () => {
    expect(
      AuditQuery.parse({ actorId: ID, action: 'admin.login', entityType: 'lesson' }),
    ).toMatchObject({ actorId: ID, action: 'admin.login' });
    expect(AuditQuery.safeParse({ actorId: 'nope' }).success).toBe(false);
    expect(AuditQuery.safeParse({ entityId: 'nope' }).success).toBe(false);
  });

  it('carries a system row with no actor, entity or IP', () => {
    const page = AuditListResponse.parse({
      data: [
        {
          id: ID,
          at: '2026-11-19T06:00:00.000Z',
          actorId: null,
          action: 'admin.login_failed',
          entityType: null,
          entityId: null,
          before: null,
          after: { reason: 'credentials' },
          ip: null,
        },
      ],
      nextCursor: null,
    });
    expect(page.data[0]?.actorId).toBeNull();
  });
});

describe('admin content status contract (AQ22)', () => {
  it('knows the three kinds and the four statuses', () => {
    expect(AdminContentKind.options).toEqual(['unit', 'lesson', 'word']);
    expect(SetContentStatusRequest.parse({ from: 'in_review', to: 'live' })).toEqual({
      from: 'in_review',
      to: 'live',
    });
    expect(SetContentStatusRequest.safeParse({ from: 'draft', to: 'retired' }).success).toBe(false);
  });

  it('returns the item with its new status', () => {
    expect(
      SetContentStatusResponse.parse({
        kind: 'word',
        id: ID,
        status: 'live',
        publishedVersion: null,
      }),
    ).toEqual({ kind: 'word', id: ID, status: 'live', publishedVersion: null });
    // AQ24: a lesson going live reports the version it was frozen as.
    expect(
      SetContentStatusResponse.parse({
        kind: 'lesson',
        id: ID,
        status: 'live',
        publishedVersion: 3,
      }).publishedVersion,
    ).toBe(3);
    expect(
      SetContentStatusResponse.safeParse({
        kind: 'lesson',
        id: ID,
        status: 'live',
        publishedVersion: 0,
      }).success,
    ).toBe(false);
    expect(
      SetContentStatusResponse.safeParse({ kind: 'exam', id: ID, status: 'live' }).success,
    ).toBe(false);
  });
});
