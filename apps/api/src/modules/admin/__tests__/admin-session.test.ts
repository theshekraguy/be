import { describe, expect, it } from 'vitest';
import {
  ADMIN_COOKIE,
  adminCookieHeader,
  readAdminCookie,
  signAdminSession,
  verifyAdminSession,
} from '../admin-session.js';

const SECRET = 'a'.repeat(48);
const claims = { uid: '01932000-0000-7000-8000-000000000001', tv: 3, exp: 2_000 };

describe('admin session cookie — AQ16', () => {
  it('round-trips its claims', () => {
    expect(verifyAdminSession(SECRET, signAdminSession(SECRET, claims), 1_000)).toEqual(claims);
  });

  it('refuses another secret, a tampered payload or MAC, and an expired cookie', () => {
    const token = signAdminSession(SECRET, claims);
    const [payload, mac] = token.split('.') as [string, string];
    expect(verifyAdminSession('b'.repeat(48), token, 1_000)).toBeNull();
    const forged = Buffer.from(JSON.stringify({ ...claims, uid: 'someone-else' })).toString(
      'base64url',
    );
    expect(verifyAdminSession(SECRET, `${forged}.${mac}`, 1_000)).toBeNull();
    expect(verifyAdminSession(SECRET, `${payload}.${mac.slice(1)}x`, 1_000)).toBeNull();
    expect(verifyAdminSession(SECRET, token, 2_000)).toBeNull();
  });

  it('refuses malformed tokens', () => {
    for (const t of ['', 'nodot', '.mac', 'a.b.c']) {
      expect(verifyAdminSession(SECRET, t, 0)).toBeNull();
    }
    const notJson = Buffer.from('not json').toString('base64url');
    const wrongShape = Buffer.from(JSON.stringify({ uid: 1 })).toString('base64url');
    // Correctly MAC'd but not a session: still refused.
    const sign = (p: string): string =>
      `${p}.${signAdminSession(SECRET, claims).split('.')[1] ?? ''}`;
    expect(verifyAdminSession(SECRET, sign(notJson), 0)).toBeNull();
    expect(verifyAdminSession(SECRET, sign(wrongShape), 0)).toBeNull();
  });

  it('sets a __Host- cookie that is HttpOnly, Secure and SameSite=Strict', () => {
    const h = adminCookieHeader('v', 60);
    expect(h).toBe(`${ADMIN_COOKIE}=v; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=60`);
    expect(adminCookieHeader('', -5)).toContain('Max-Age=0');
  });

  it('reads only its own cookie from a Cookie header', () => {
    expect(readAdminCookie(`a=1; ${ADMIN_COOKIE}=tok; b=2`)).toBe('tok');
    expect(readAdminCookie('a=1; junk; b=2')).toBeNull();
    expect(readAdminCookie(`${ADMIN_COOKIE}=`)).toBeNull();
    expect(readAdminCookie(undefined)).toBeNull();
  });
});
