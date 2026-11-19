import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The admin session cookie — `20 §5.3`, `05 §16` AQ16.
 *
 * A separate, simpler path from the learner JWT (`20 §5.3`): an httpOnly cookie the
 * admin SPA's JavaScript never sees. Stateless — an HMAC-SHA256 over
 * `{ uid, tv, exp }` with `ADMIN_SESSION_SECRET` — so no session table is needed.
 * `tv` is `users.token_version` at login: logout (and account deletion) bump it, which
 * kills every outstanding cookie at once, server-side.
 */

/** `__Host-`: Secure, Path=/, no Domain — the browser refuses it otherwise. */
export const ADMIN_COOKIE = '__Host-boro_admin';

/** Every admin request must carry it; a cross-site form cannot set a custom header (CSRF). */
export const ADMIN_CSRF_HEADER = 'x-boro-admin';

export interface AdminSessionClaims {
  readonly uid: string;
  readonly tv: number;
  /** Expiry, epoch milliseconds. */
  readonly exp: number;
}

const b64 = (s: string | Buffer): string => Buffer.from(s).toString('base64url');

function mac(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function signAdminSession(secret: string, claims: AdminSessionClaims): string {
  const payload = b64(JSON.stringify(claims));
  return `${payload}.${mac(secret, payload)}`;
}

/** Null for anything not minted by this secret, malformed, or expired at `nowMs`. */
export function verifyAdminSession(
  secret: string,
  token: string,
  nowMs: number,
): AdminSessionClaims | null {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(mac(secret, payload));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof claims !== 'object' || claims === null) return null;
  const c = claims as Partial<AdminSessionClaims>;
  if (typeof c.uid !== 'string' || typeof c.tv !== 'number' || typeof c.exp !== 'number') {
    return null;
  }
  if (c.exp <= nowMs) return null;
  return { uid: c.uid, tv: c.tv, exp: c.exp };
}

/** The `Set-Cookie` value. `Max-Age=0` with an empty value clears it. */
export function adminCookieHeader(value: string, maxAgeSeconds: number): string {
  return [
    `${ADMIN_COOKIE}=${value}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Strict',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ].join('; ');
}

/** The admin cookie's value from a `Cookie` request header, or null. */
export function readAdminCookie(header: string | undefined): string | null {
  if (header === undefined) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === ADMIN_COOKIE) {
      const v = part.slice(eq + 1).trim();
      return v.length > 0 ? v : null;
    }
  }
  return null;
}
