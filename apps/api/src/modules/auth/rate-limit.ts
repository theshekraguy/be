/**
 * In-process fixed-window rate limiting.
 *
 * `20 §5` removes Redis for v0.1 and names in-process rate limiting as the
 * replacement; with one API process on one box (`20 §5`) a `Map` is the whole
 * cluster. It resets on restart, which for throttling is acceptable: the worst case
 * is an attacker getting one extra window after a deploy.
 */
export interface LimitRule {
  readonly limit: number;
  readonly windowMs: number;
}

export interface Limiter {
  /** Counts one event against `key`. */
  hit(
    key: string,
    nowMs: number,
  ): { readonly allowed: boolean; readonly retryAfterSeconds: number };
  /** Whether `key` is currently over its limit, without counting anything. */
  blocked(
    key: string,
    nowMs: number,
  ): { readonly blocked: boolean; readonly retryAfterSeconds: number };
  reset(key: string): void;
}

/** Above this many tracked keys, expired windows are swept so memory stays bounded. */
const SWEEP_AT = 10_000;

export function createLimiter(rule: LimitRule): Limiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  const sweep = (nowMs: number): void => {
    if (windows.size < SWEEP_AT) return;
    for (const [k, w] of windows) if (w.resetAt <= nowMs) windows.delete(k);
  };

  const live = (key: string, nowMs: number): { count: number; resetAt: number } | null => {
    const w = windows.get(key);
    if (w === undefined || w.resetAt <= nowMs) return null;
    return w;
  };

  const retryAfter = (resetAt: number, nowMs: number): number =>
    Math.max(1, Math.ceil((resetAt - nowMs) / 1000));

  return {
    hit(key, nowMs) {
      sweep(nowMs);
      const w = live(key, nowMs) ?? { count: 0, resetAt: nowMs + rule.windowMs };
      w.count += 1;
      windows.set(key, w);
      return { allowed: w.count <= rule.limit, retryAfterSeconds: retryAfter(w.resetAt, nowMs) };
    },
    blocked(key, nowMs) {
      const w = live(key, nowMs);
      if (w === null || w.count < rule.limit) return { blocked: false, retryAfterSeconds: 0 };
      return { blocked: true, retryAfterSeconds: retryAfter(w.resetAt, nowMs) };
    },
    reset(key) {
      windows.delete(key);
    },
  };
}

/**
 * The auth throttles. `05 §7.3` asks for per-IP and per-account throttling against
 * credential stuffing but sets no figures.
 *
 * TODO(spec): these numbers are this implementation's conservative defaults, not a
 * documented decision — raised as `05 §16` AQ10. They are deliberately
 * generous to a real learner (a typo-prone sign-in on a shared phone) and tight
 * enough that a single IP cannot sweep a password list.
 */
export const AUTH_LIMITS = {
  /** Sign-in attempts, success or not, from one IP. */
  loginPerIp: { limit: 30, windowMs: 15 * 60_000 },
  /** FAILED sign-ins against one email, from anywhere. Success clears it. */
  failuresPerAccount: { limit: 5, windowMs: 15 * 60_000 },
  /** New accounts from one IP. A household or a campus shares one IP, so not 1. */
  registerPerIp: { limit: 10, windowMs: 60 * 60_000 },
  /**
   * Guest starts from one IP (T-020). Looser than `registerPerIp`: a guest start is
   * every learner's FIRST launch, and a classroom or a carrier NAT launches together.
   * A retry for the same install returns the same guest, so it creates nothing.
   */
  guestPerIp: { limit: 30, windowMs: 60 * 60_000 },
} as const satisfies Record<string, LimitRule>;
