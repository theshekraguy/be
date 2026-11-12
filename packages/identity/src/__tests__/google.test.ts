import { beforeAll, describe, expect, it } from 'vitest';
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type CryptoKey,
  type JWTVerifyGetKey,
} from 'jose';
import { createGoogleVerifier } from '../google.js';

/**
 * Exercised against a locally generated key set — no test here talks to Google.
 * What matters is the classification: a bad token must come back `invalid` (the
 * learner's problem, never retried) and an unreachable key set `unavailable` (ours,
 * a 503), because the API answers those two very differently.
 */
const CLIENT = 'web-client.apps.googleusercontent.com';
let privateKey: CryptoKey;
let keys: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

/** `exp`: a string is a duration from now ('5m'); a number is an absolute epoch second. */
async function token(claims: Record<string, unknown> = {}, opts: { exp?: string | number } = {}) {
  return new SignJWT({ email: 'learner@gmail.com', email_verified: true, name: 'Rumi', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer('https://accounts.google.com')
    .setAudience(CLIENT)
    .setSubject('google-sub-1')
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '5m')
    .sign(privateKey);
}

/** A key set that fails `failures` times as if Google were unreachable, then works. */
function flakyKeys(failures: number): JWTVerifyGetKey {
  let left = failures;
  return async (header, input) => {
    if (left > 0) {
      left -= 1;
      throw new TypeError('fetch failed');
    }
    return keys(header, input);
  };
}

describe('createGoogleVerifier', () => {
  it('accepts a valid token and returns the identity', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys });
    const res = await verify(await token());
    expect(res).toEqual({
      kind: 'ok',
      identity: {
        sub: 'google-sub-1',
        email: 'learner@gmail.com',
        emailVerified: true,
        name: 'Rumi',
      },
    });
  });

  it('reports an unverified email as such rather than trusting it', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys });
    const res = await verify(await token({ email_verified: false, name: '' }));
    expect(res).toMatchObject({ kind: 'ok', identity: { emailVerified: false, name: null } });
  });

  it('rejects a token minted for another app', async () => {
    const verify = createGoogleVerifier({ clientIds: ['someone-else'], keys });
    expect((await verify(await token())).kind).toBe('invalid');
  });

  it('rejects an expired token', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys });
    const expired = await token({}, { exp: Math.floor(Date.now() / 1000) - 60 });
    expect(await verify(expired)).toEqual({ kind: 'invalid', reason: 'ERR_JWT_EXPIRED' });
  });

  it('rejects garbage without calling it an outage', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys });
    expect((await verify('not-a-jwt')).kind).toBe('invalid');
  });

  it('rejects a token with no email, which cannot become an account', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys });
    expect(await verify(await token({ email: undefined }))).toEqual({
      kind: 'invalid',
      reason: 'no_email',
    });
  });

  it('retries a key-fetch failure once', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys: flakyKeys(1) });
    expect((await verify(await token())).kind).toBe('ok');
  });

  it('reports an outage as unavailable, never as a bad token', async () => {
    const verify = createGoogleVerifier({ clientIds: [CLIENT], keys: flakyKeys(2) });
    expect(await verify(await token())).toEqual({ kind: 'unavailable' });
  });

  it('opens the breaker after repeated outages and closes it after the cooldown', async () => {
    let clock = 1_000;
    const verify = createGoogleVerifier({
      clientIds: [CLIENT],
      keys: flakyKeys(6), // two calls x (attempt + retry) fail, then recovers
      breakerThreshold: 2,
      breakerCooldownMs: 10_000,
      now: () => clock,
    });
    const t = await token();
    expect((await verify(t)).kind).toBe('unavailable');
    expect((await verify(t)).kind).toBe('unavailable'); // breaker opens here
    expect((await verify(t)).kind).toBe('unavailable'); // fails fast: no fetch made
    clock += 10_001;
    // Two of the six failures were never spent because the open breaker skipped the
    // fetch; spend them, then confirm recovery.
    expect((await verify(t)).kind).toBe('unavailable');
    clock += 10_001;
    expect((await verify(t)).kind).toBe('ok');
  });

  it('refuses to be built without a client id', () => {
    expect(() => createGoogleVerifier({ clientIds: [] })).toThrow(/no client ids/);
  });
});
