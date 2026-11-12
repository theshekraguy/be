/**
 * Google Sign-In ID-token verification — a ring-3 vendor adapter (CLAUDE.md §3.3,
 * `05 §13`).
 *
 * The app sends the ID token Google's SDK gave it; this checks the signature against
 * Google's published keys, and the issuer, audience and expiry. Nothing else in the
 * codebase talks to Google.
 *
 * `05 §13` asks every vendor adapter for a timeout, a retry policy, a circuit breaker
 * and a documented fallback:
 *
 * - **Timeout**: the key fetch is bounded (`timeoutMs`). A learner on 3G must get an
 *   answer, not a spinner.
 * - **Retry**: one, on a key-fetch failure only. A bad token is never retried.
 * - **Circuit breaker**: after `breakerThreshold` consecutive fetch failures, calls
 *   fail fast with `unavailable` for `breakerCooldownMs` instead of each waiting out
 *   a timeout against a Google outage.
 * - **Fallback**: there is none for Google itself. The caller answers
 *   `SERVICE_UNAVAILABLE`, and email/password sign-in keeps working.
 */
import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

/** Google's documented JWKS endpoint for ID tokens. */
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

/** Google issues ID tokens under both spellings of its issuer. */
const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

export interface GoogleIdentity {
  /** Google's stable account id. Emails change; `sub` does not. */
  readonly sub: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name: string | null;
}

export type GoogleVerifyResult =
  | { readonly kind: 'ok'; readonly identity: GoogleIdentity }
  /** The token is not one we accept. Never retried, never a server fault. */
  | { readonly kind: 'invalid'; readonly reason: string }
  /** Google's keys could not be fetched. The caller should answer 503. */
  | { readonly kind: 'unavailable' };

export interface GoogleVerifierConfig {
  /**
   * OAuth client ids whose tokens are accepted (`aud`). An Android app sees its
   * WEB client id here, not its Android one, so both may be listed.
   */
  readonly clientIds: readonly string[];
  readonly timeoutMs?: number;
  readonly breakerThreshold?: number;
  readonly breakerCooldownMs?: number;
  /** Injected for tests. Production uses Google's remote key set. */
  readonly keys?: JWTVerifyGetKey;
  /** Injected for tests; the breaker needs a clock it does not own. */
  readonly now?: () => number;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleVerifyResult>;

const DEFAULTS = { timeoutMs: 5_000, breakerThreshold: 3, breakerCooldownMs: 30_000 };

/** Errors that mean "we could not reach Google", as opposed to "the token is bad". */
function isFetchFailure(err: unknown): boolean {
  return (
    err instanceof errors.JWKSTimeout ||
    (err instanceof errors.JOSEError && err.code === 'ERR_JOSE_GENERIC') ||
    (err instanceof Error && !(err instanceof errors.JOSEError))
  );
}

export function createGoogleVerifier(cfg: GoogleVerifierConfig): GoogleVerifier {
  if (cfg.clientIds.length === 0) throw new Error('createGoogleVerifier: no client ids');
  const timeoutMs = cfg.timeoutMs ?? DEFAULTS.timeoutMs;
  const threshold = cfg.breakerThreshold ?? DEFAULTS.breakerThreshold;
  const cooldownMs = cfg.breakerCooldownMs ?? DEFAULTS.breakerCooldownMs;
  const now = cfg.now ?? Date.now;
  const keys =
    cfg.keys ?? createRemoteJWKSet(new URL(GOOGLE_JWKS_URL), { timeoutDuration: timeoutMs });

  let consecutiveFailures = 0;
  let openUntil = 0;

  const attempt = async (idToken: string): Promise<JWTPayload> => {
    const { payload } = await jwtVerify(idToken, keys, {
      issuer: GOOGLE_ISSUERS,
      audience: [...cfg.clientIds],
      algorithms: ['RS256'],
    });
    return payload;
  };

  return async (idToken) => {
    if (now() < openUntil) return { kind: 'unavailable' };

    let payload: JWTPayload;
    try {
      try {
        payload = await attempt(idToken);
      } catch (err: unknown) {
        if (!isFetchFailure(err)) throw err;
        payload = await attempt(idToken); // the one retry `05 §13` allows
      }
    } catch (err: unknown) {
      if (isFetchFailure(err)) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= threshold) openUntil = now() + cooldownMs;
        return { kind: 'unavailable' };
      }
      consecutiveFailures = 0;
      const reason = err instanceof errors.JOSEError ? err.code : 'unknown';
      return { kind: 'invalid', reason };
    }
    consecutiveFailures = 0;

    const sub = payload.sub;
    const email = payload['email'];
    if (typeof sub !== 'string' || sub.length === 0) return { kind: 'invalid', reason: 'no_sub' };
    // `20 §3.1`'s account model is email-keyed (`users_identity_present`), so a
    // Google token without an email cannot become an account.
    if (typeof email !== 'string' || email.length === 0) {
      return { kind: 'invalid', reason: 'no_email' };
    }
    const name = payload['name'];
    return {
      kind: 'ok',
      identity: {
        sub,
        email,
        emailVerified: payload['email_verified'] === true,
        name: typeof name === 'string' && name.length > 0 ? name : null,
      },
    };
  };
}
