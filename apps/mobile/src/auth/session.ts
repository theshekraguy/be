/**
 * The learner's session on this device — T-020, `03 ON-6`, `05 §7.2`.
 *
 * The app never has a signed-out state in v0.1. The first call that needs a learner
 * starts a GUEST bound to this install (`POST /v1/auth/guest`), and from then on the
 * tokens live in secure storage and rotate on refresh. Sign-up later upgrades that
 * same guest in place on the server (DBQ6), so nothing here has to merge anything.
 *
 * Pure logic: storage, transport, clock and id generation are injected, so this runs
 * in Node under Vitest with no Expo module loaded.
 */
import { z } from 'zod';
import {
  TokenPair,
  type AuthResponse,
  type GuestStartRequest,
  type RefreshRequest,
} from '@boro/schemas';
import { ApiError, isAuthRejection } from '../api/errors';

/** `expo-secure-store` in the app; a Map in tests. */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** The two unauthenticated auth calls this module needs. */
export interface AuthTransport {
  startGuest(body: GuestStartRequest): Promise<AuthResponse>;
  refresh(body: RefreshRequest): Promise<TokenPair>;
}

export interface SessionDeps {
  readonly store: KeyValueStore;
  readonly transport: AuthTransport;
  readonly now: () => number;
  readonly newInstallId: () => string;
}

export interface SessionManager {
  /** A usable access token, starting a guest or refreshing as needed. */
  accessToken(): Promise<string>;
  /** The server rejected the current access token: refresh before the next call. */
  invalidate(): void;
  /** The stable id of this install. Minted once, on first use. */
  installId(): Promise<string>;
  /**
   * The account is gone (`POST /v1/me/delete`). Drop the session AND the
   * signed-out flag, unlike `signOut`, so the next call starts a fresh guest
   * instead of staying signed out (P34).
   */
  forgetAccount(): Promise<void>;
}

/** Storage keys. Prefixed, because secure storage is shared with every Expo module. */
export const STORAGE_KEYS = {
  installId: 'boro.installId',
  session: 'boro.session',
  signedOut: 'boro.signedOut',
} as const;

/**
 * Refresh this long before the access token's stated expiry. The phone's clock
 * and the server's disagree by seconds, and a request in flight on 3G takes a few
 * more; a token that expires mid-request is a wasted round trip and a retry.
 */
const EXPIRY_SKEW_MS = 60_000;

/** `05 §16` AQ12. v0.1 ships on Android only (`20 §1`). */
const PLATFORM = 'android';

const StoredSession = z.object({ tokens: TokenPair, isGuest: z.boolean() });
type StoredSession = z.infer<typeof StoredSession>;

export function createSessionManager(deps: SessionDeps): SessionManager {
  let cached: StoredSession | null | undefined;
  let forceRefresh = false;
  /**
   * Bumped when the session is dropped. A refresh already in flight must not
   * write its tokens back afterwards: the account they belong to is gone, and
   * putting them back would skip the fresh guest the deletion promised.
   */
  let epoch = 0;
  /**
   * One token operation at a time. Two screens asking at once must not both refresh:
   * the second would present a refresh token the first just rotated, the server
   * would read that as theft (`05 §7.2` reuse detection), and revoke the family.
   */
  let inFlight: Promise<string> | null = null;

  async function installId(): Promise<string> {
    const existing = await deps.store.get(STORAGE_KEYS.installId);
    if (existing !== null && z.uuid().safeParse(existing).success) return existing;
    const minted = deps.newInstallId();
    await deps.store.set(STORAGE_KEYS.installId, minted);
    return minted;
  }

  async function load(): Promise<StoredSession | null> {
    if (cached !== undefined) return cached;
    const raw = await deps.store.get(STORAGE_KEYS.session);
    cached = parseStored(raw);
    return cached;
  }

  async function save(session: StoredSession, seen: number): Promise<void> {
    // `seen` is the epoch at the start of the refresh or guest start, not at
    // the write. A forget that lands while the network call is in flight has
    // already moved `epoch`, and this write belongs to the account that is gone.
    if (seen !== epoch) return;
    await deps.store.set(STORAGE_KEYS.session, JSON.stringify(session));
    if (seen !== epoch) {
      await deps.store.delete(STORAGE_KEYS.session);
      return;
    }
    cached = session;
  }

  async function clear(): Promise<void> {
    epoch += 1;
    cached = null;
    await deps.store.delete(STORAGE_KEYS.session);
  }

  /** Clears the session and the signed-out flag. The install id stays. */
  async function forgetAccount(): Promise<void> {
    forceRefresh = false;
    await clear();
    await deps.store.delete(STORAGE_KEYS.signedOut);
  }

  /**
   * A full account whose session died. Remembered, so the next call does NOT start
   * a fresh guest: that would put the learner in an empty account and make their
   * real one look lost. They stay signed out until they sign in again.
   *
   * TODO(spec): T-021 owns the sign-in screen this state should route to.
   */
  async function signOut(): Promise<never> {
    await clear();
    await deps.store.set(STORAGE_KEYS.signedOut, '1');
    throw new ApiError('UNAUTHENTICATED', 401);
  }

  async function startGuest(): Promise<string> {
    const seen = epoch;
    // Idempotent on the install id (`03 ON-6`): a guest whose tokens were lost
    // resumes the same guest and the same progress, not a fresh one.
    const res = await deps.transport.startGuest({
      deviceInstallId: await installId(),
      locale: 'bn',
      platform: PLATFORM,
    });
    await save({ tokens: res.tokens, isGuest: res.user.isGuest }, seen);
    return res.tokens.accessToken;
  }

  async function refresh(session: StoredSession): Promise<string> {
    const seen = epoch;
    try {
      const tokens = await deps.transport.refresh({
        refreshToken: session.tokens.refreshToken,
        deviceInstallId: await installId(),
        platform: PLATFORM,
      });
      await save({ tokens, isGuest: session.isGuest }, seen);
      return tokens.accessToken;
    } catch (err: unknown) {
      // Offline, or a 5xx: keep the tokens. Losing them on a dead network would
      // turn a full account into a guest the next time the radio comes back.
      if (!isAuthRejection(err)) throw err;
      // A guest's credential is its install id, so a dead refresh token is
      // recoverable. A full account's is not: it needs its password or Google.
      if (!session.isGuest) return signOut();
      await clear();
      return startGuest();
    }
  }

  async function resolve(): Promise<string> {
    const session = await load();
    if (session === null) {
      if ((await deps.store.get(STORAGE_KEYS.signedOut)) !== null) {
        throw new ApiError('UNAUTHENTICATED', 401);
      }
      return startGuest();
    }

    const now = deps.now();
    if (Date.parse(session.tokens.refreshExpiresAt) <= now) {
      if (!session.isGuest) return signOut();
      await clear();
      return startGuest();
    }

    const accessLive = Date.parse(session.tokens.accessExpiresAt) - EXPIRY_SKEW_MS > now;
    if (accessLive && !forceRefresh) return session.tokens.accessToken;

    forceRefresh = false;
    return refresh(session);
  }

  return {
    installId,
    invalidate(): void {
      forceRefresh = true;
    },
    async accessToken(): Promise<string> {
      if (inFlight !== null) return inFlight;
      inFlight = resolve();
      try {
        return await inFlight;
      } finally {
        inFlight = null;
      }
    },
    forgetAccount,
  };
}

/** Anything unreadable is treated as no session: the guest path recovers it. */
function parseStored(raw: string | null): StoredSession | null {
  if (raw === null) return null;
  try {
    const parsed = StoredSession.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
