import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  type KeyObject,
} from 'node:crypto';
import { SignJWT, errors, jwtVerify } from 'jose';
import type { Band } from '@boro/schemas';

/**
 * Token minting and checking — `05 §7.2`.
 *
 * access  : JWT, RS256, 15 min, claims { sub, tier, band, roles, sid, ver }
 * refresh : opaque 256-bit random, SHA-256 at rest, 90 days, rotates on every use
 *
 * RS256 rather than a shared secret, as `05 §7.2` specifies: whatever only needs to
 * CHECK a token holds the public half and cannot mint one.
 */

const ISSUER = 'boro-eilish';
const AUDIENCE = 'boro-eilish:api';
const ALG = 'RS256';

export interface AccessClaims {
  readonly sub: string;
  /** `05 §7.2`. Always 'free' in v0.1, which has no paid tier (`20 §4`). */
  readonly tier: 'free' | 'super';
  readonly band: Band;
  readonly roles: readonly string[];
  /** The refresh-token family this access token was issued under. */
  readonly sid: string;
  /** `users.token_version` at issue; a bump invalidates the token (`05 §7.2`). */
  readonly ver: number;
}

export type VerifyResult =
  | { readonly kind: 'ok'; readonly claims: AccessClaims }
  | { readonly kind: 'expired' }
  | { readonly kind: 'invalid' };

export interface TokenIssuer {
  signAccess(claims: AccessClaims, nowMs: number): Promise<{ token: string; expiresAtMs: number }>;
  verifyAccess(token: string, nowMs: number): Promise<VerifyResult>;
}

export function createTokenIssuer(cfg: {
  readonly privateKeyPem: string;
  readonly accessTtlSeconds: number;
}): TokenIssuer {
  const privateKey: KeyObject = createPrivateKey(cfg.privateKeyPem);
  const publicKey: KeyObject = createPublicKey(privateKey);

  return {
    async signAccess(claims, nowMs) {
      const iat = Math.floor(nowMs / 1000);
      const exp = iat + cfg.accessTtlSeconds;
      const token = await new SignJWT({
        tier: claims.tier,
        band: claims.band,
        roles: [...claims.roles],
        sid: claims.sid,
        ver: claims.ver,
      })
        .setProtectedHeader({ alg: ALG, typ: 'JWT' })
        .setSubject(claims.sub)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(privateKey);
      return { token, expiresAtMs: exp * 1000 };
    },

    async verifyAccess(token, nowMs) {
      try {
        const { payload } = await jwtVerify(token, publicKey, {
          issuer: ISSUER,
          audience: AUDIENCE,
          // Pinned: never let the token's own header choose the algorithm.
          algorithms: [ALG],
          currentDate: new Date(nowMs),
        });
        const { sub, tier, band, roles, sid, ver } = payload;
        if (
          typeof sub !== 'string' ||
          (tier !== 'free' && tier !== 'super') ||
          (band !== 'beginner' && band !== 'medium' && band !== 'advanced') ||
          !Array.isArray(roles) ||
          !roles.every((r) => typeof r === 'string') ||
          typeof sid !== 'string' ||
          typeof ver !== 'number'
        ) {
          return { kind: 'invalid' };
        }
        return { kind: 'ok', claims: { sub, tier, band, roles: roles as string[], sid, ver } };
      } catch (err: unknown) {
        return err instanceof errors.JWTExpired ? { kind: 'expired' } : { kind: 'invalid' };
      }
    },
  };
}

/** `05 §7.2`: an opaque 256-bit token. Only its hash is ever stored. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): Uint8Array {
  return new Uint8Array(createHash('sha256').update(token, 'utf8').digest());
}
