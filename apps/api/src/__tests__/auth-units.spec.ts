import { describe, expect, it } from 'vitest';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { SignJWT, UnsecuredJWT } from 'jose';
import { createLimiter } from '../modules/auth/rate-limit.js';
import { createTokenIssuer, hashRefreshToken, newRefreshToken } from '../modules/auth/tokens.js';
import { hashPassword, verifyPassword } from '../modules/auth/password.js';
import { TEST_PRIVATE_KEY_PEM, generateRsaPem } from './keys.js';

const T0 = Date.parse('2026-11-12T06:00:00Z');
const CLAIMS = {
  sub: '01932000-0000-7000-8000-00000000000d',
  tier: 'free',
  band: 'beginner',
  roles: ['learner'],
  sid: '01932000-0000-7000-8000-0000000000ff',
  ver: 1,
} as const;

describe('access tokens — 05 §7.2', () => {
  const issuer = createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 });

  it('round-trips the documented claims and expires after 15 minutes', async () => {
    const { token, expiresAtMs } = await issuer.signAccess(CLAIMS, T0);
    expect(expiresAtMs).toBe(T0 + 900_000);
    expect(await issuer.verifyAccess(token, T0 + 60_000)).toEqual({ kind: 'ok', claims: CLAIMS });
    expect(await issuer.verifyAccess(token, T0 + 901_000)).toEqual({ kind: 'expired' });
  });

  it('is RS256 — the header names it and nothing else is accepted', async () => {
    const { token } = await issuer.signAccess(CLAIMS, T0);
    const header = JSON.parse(Buffer.from(token.split('.')[0] ?? '', 'base64url').toString());
    expect(header.alg).toBe('RS256');
  });

  it('rejects a token signed by another key', async () => {
    const other = createTokenIssuer({ privateKeyPem: generateRsaPem(2048), accessTtlSeconds: 900 });
    const { token } = await other.signAccess(CLAIMS, T0);
    expect(await issuer.verifyAccess(token, T0)).toEqual({ kind: 'invalid' });
  });

  it('rejects an unsigned (alg: none) token', async () => {
    const forged = new UnsecuredJWT({ ...CLAIMS })
      .setIssuer('boro-eilish')
      .setAudience('boro-eilish:api')
      .setExpirationTime(Math.floor(T0 / 1000) + 600)
      .encode();
    expect(await issuer.verifyAccess(forged, T0)).toEqual({ kind: 'invalid' });
  });

  it('rejects an HS256 token keyed with the PUBLIC key (algorithm confusion)', async () => {
    // The classic RS256 attack: sign HMAC with the public key the server publishes.
    const pub = createPublicKey(TEST_PRIVATE_KEY_PEM);
    const secret = new TextEncoder().encode(pub.export({ type: 'spki', format: 'pem' }) as string);
    const forged = await new SignJWT({ ...CLAIMS })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(CLAIMS.sub)
      .setIssuer('boro-eilish')
      .setAudience('boro-eilish:api')
      .setExpirationTime(Math.floor(T0 / 1000) + 600)
      .sign(secret);
    expect(await issuer.verifyAccess(forged, T0)).toEqual({ kind: 'invalid' });
  });

  it('rejects a well-signed token whose claims are malformed', async () => {
    const pem = TEST_PRIVATE_KEY_PEM;
    const bad = await new SignJWT({
      tier: 'platinum',
      band: 'beginner',
      roles: [],
      sid: 's',
      ver: 1,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(CLAIMS.sub)
      .setIssuer('boro-eilish')
      .setAudience('boro-eilish:api')
      .setExpirationTime(Math.floor(T0 / 1000) + 600)
      .sign(createPrivateKey(pem));
    expect(await issuer.verifyAccess(bad, T0)).toEqual({ kind: 'invalid' });
  });

  it('rejects garbage', async () => {
    expect(await issuer.verifyAccess('a.b.c', T0)).toEqual({ kind: 'invalid' });
  });
});

describe('refresh tokens — 05 §7.2', () => {
  it('are 256-bit, unique, and stored only as a SHA-256', () => {
    const a = newRefreshToken();
    const b = newRefreshToken();
    expect(Buffer.from(a, 'base64url')).toHaveLength(32);
    expect(a).not.toBe(b);
    const h = hashRefreshToken(a);
    expect(h).toHaveLength(32);
    expect(Buffer.from(h).toString('base64url')).not.toBe(a);
    expect(hashRefreshToken(a)).toEqual(h);
  });
});

describe('passwords — 05 §7.1', () => {
  it('hashes with Argon2id and verifies', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(h, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(h, 'wrong horse battery')).toBe(false);
  });

  it('answers false for an account with no password, without throwing', async () => {
    expect(await verifyPassword(null, 'anything at all')).toBe(false);
  });

  it('answers false for a corrupt stored hash rather than letting anyone in', async () => {
    expect(await verifyPassword('not-a-hash', 'anything at all')).toBe(false);
  });
});

describe('the in-process limiter — 20 §5', () => {
  it('allows up to the limit in a window, then refuses with a retry hint', () => {
    const l = createLimiter({ limit: 2, windowMs: 60_000 });
    expect(l.hit('ip', T0).allowed).toBe(true);
    expect(l.hit('ip', T0 + 1).allowed).toBe(true);
    const third = l.hit('ip', T0 + 2);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(60);
  });

  it('opens a fresh window once the old one has passed', () => {
    const l = createLimiter({ limit: 1, windowMs: 1_000 });
    l.hit('k', T0);
    expect(l.hit('k', T0 + 10).allowed).toBe(false);
    expect(l.hit('k', T0 + 1_000).allowed).toBe(true);
  });

  it('reports blocked without counting, and reset clears it', () => {
    const l = createLimiter({ limit: 1, windowMs: 1_000 });
    expect(l.blocked('k', T0).blocked).toBe(false);
    l.hit('k', T0);
    expect(l.blocked('k', T0).blocked).toBe(true);
    expect(l.blocked('k', T0).blocked).toBe(true); // still 1 hit, not 3
    l.reset('k');
    expect(l.blocked('k', T0).blocked).toBe(false);
  });

  it('keys are independent', () => {
    const l = createLimiter({ limit: 1, windowMs: 1_000 });
    l.hit('a', T0);
    expect(l.hit('b', T0).allowed).toBe(true);
  });

  it('sweeps expired windows so memory stays bounded', () => {
    const l = createLimiter({ limit: 1, windowMs: 1_000 });
    for (let i = 0; i < 10_001; i++) l.hit(`k${i}`, T0);
    // Every window above has expired; the next hit triggers the sweep and still works.
    expect(l.hit('fresh', T0 + 5_000).allowed).toBe(true);
    expect(l.blocked('k1', T0 + 5_000).blocked).toBe(false);
  });
});
