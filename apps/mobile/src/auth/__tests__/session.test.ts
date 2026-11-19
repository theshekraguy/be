import { describe, expect, it } from 'vitest';
import type { AuthResponse, GuestStartRequest, RefreshRequest, TokenPair } from '@boro/schemas';
import { ApiError } from '../../api/errors';
import {
  STORAGE_KEYS,
  createSessionManager,
  type AuthTransport,
  type KeyValueStore,
} from '../session';

/**
 * T-020's app side. The behaviours that matter are the ones that lose a learner's
 * progress when they go wrong: a second guest minted for one install, two refreshes
 * racing on one token (the server revokes the family), and a dead network mistaken
 * for a dead session.
 */

const NOW = Date.parse('2026-11-18T10:00:00.000Z');
const MIN = 60_000;
const INSTALL = '0193a000-0000-7000-8000-000000000001';
const USER = '0193a000-0000-7000-8000-0000000000aa';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => {
      data.set(k, v);
    },
    delete: async (k) => {
      data.delete(k);
    },
  };
}

function pair(n: number, accessTtlMs = 15 * MIN, refreshTtlMs = 90 * 24 * 60 * MIN): TokenPair {
  return {
    accessToken: `access-${n}`,
    accessExpiresAt: new Date(NOW + accessTtlMs).toISOString(),
    refreshToken: `refresh-${n}`,
    refreshExpiresAt: new Date(NOW + refreshTtlMs).toISOString(),
  };
}

function authResponse(tokens: TokenPair, isGuest = true): AuthResponse {
  return {
    user: {
      id: USER,
      email: null,
      displayName: '',
      isGuest,
      locale: 'bn',
      isMinor: false,
      band: 'beginner',
      onboardingComplete: false,
      placementComplete: false,
      createdAt: new Date(NOW).toISOString(),
    },
    tokens,
  };
}

interface Calls {
  guest: GuestStartRequest[];
  refresh: RefreshRequest[];
}

function transport(overrides: Partial<AuthTransport> = {}): AuthTransport & { calls: Calls } {
  const calls: Calls = { guest: [], refresh: [] };
  let n = 0;
  return {
    calls,
    startGuest: async (body) => {
      calls.guest.push(body);
      n += 1;
      return overrides.startGuest ? overrides.startGuest(body) : authResponse(pair(n));
    },
    refresh: async (body) => {
      calls.refresh.push(body);
      n += 1;
      return overrides.refresh ? overrides.refresh(body) : pair(n);
    },
  };
}

function manager(store: KeyValueStore, t: AuthTransport, now = NOW) {
  let ids = 0;
  return createSessionManager({
    store,
    transport: t,
    now: () => now,
    newInstallId: () => {
      ids += 1;
      return ids === 1 ? INSTALL : `0193a000-0000-7000-8000-00000000000${ids}`;
    },
  });
}

const stored = (tokens: TokenPair, isGuest = true): string => JSON.stringify({ tokens, isGuest });

describe('the first launch', () => {
  it('starts a guest bound to a freshly minted install id, and stores both', async () => {
    const store = memoryStore();
    const t = transport();
    const token = await manager(store, t).accessToken();

    expect(token).toBe('access-1');
    expect(t.calls.guest).toEqual([
      { deviceInstallId: INSTALL, locale: 'bn', platform: 'android' },
    ]);
    expect(store.data.get(STORAGE_KEYS.installId)).toBe(INSTALL);
    expect(JSON.parse(store.data.get(STORAGE_KEYS.session) ?? 'null')).toMatchObject({
      isGuest: true,
      tokens: { accessToken: 'access-1' },
    });
  });

  it('starts exactly one guest when several screens ask at once', async () => {
    const t = transport();
    const session = manager(memoryStore(), t);
    const tokens = await Promise.all([
      session.accessToken(),
      session.accessToken(),
      session.accessToken(),
    ]);
    expect(new Set(tokens)).toEqual(new Set(['access-1']));
    expect(t.calls.guest).toHaveLength(1);
  });

  it('keeps the install id across restarts, so the guest resumes (03 ON-6)', async () => {
    const store = memoryStore();
    await manager(store, transport()).accessToken();
    store.data.delete(STORAGE_KEYS.session); // tokens lost, e.g. a keystore reset

    const t = transport();
    await manager(store, t).accessToken();
    expect(t.calls.guest[0]?.deviceInstallId).toBe(INSTALL);
  });

  it('replaces an install id that is not a uuid', async () => {
    const store = memoryStore({ [STORAGE_KEYS.installId]: 'garbage' });
    const t = transport();
    await manager(store, t).accessToken();
    expect(t.calls.guest[0]?.deviceInstallId).toBe(INSTALL);
  });
});

describe('a stored session', () => {
  it('uses a live access token without a network call', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7)),
    });
    const t = transport();
    expect(await manager(store, t).accessToken()).toBe('access-7');
    expect(t.calls.guest).toHaveLength(0);
    expect(t.calls.refresh).toHaveLength(0);
  });

  it('refreshes a token about to expire, with this install id, and stores the rotation', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, 30_000)),
    });
    const t = transport();
    expect(await manager(store, t).accessToken()).toBe('access-1');
    expect(t.calls.refresh).toEqual([
      { refreshToken: 'refresh-7', deviceInstallId: INSTALL, platform: 'android' },
    ]);
    expect(store.data.get(STORAGE_KEYS.session)).toContain('refresh-1');
  });

  it('refreshes ONCE when several calls find the token expired', async () => {
    // Two refreshes would present one rotated token twice; the server reads that
    // as theft and revokes the whole family (`05 §7.2`).
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, -MIN)),
    });
    const t = transport();
    const session = manager(store, t);
    await Promise.all([session.accessToken(), session.accessToken(), session.accessToken()]);
    expect(t.calls.refresh).toHaveLength(1);
  });

  it('refreshes after invalidate() even if the token looks live', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7)),
    });
    const t = transport();
    const session = manager(store, t);
    session.invalidate();
    expect(await session.accessToken()).toBe('access-1');
    expect(await session.accessToken()).toBe('access-1');
    expect(t.calls.refresh).toHaveLength(1);
  });

  it('treats an unreadable stored session as none', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: '{not json',
    });
    const t = transport();
    await manager(store, t).accessToken();
    expect(t.calls.guest).toHaveLength(1);
  });
});

describe('when the refresh fails', () => {
  const expired = (isGuest: boolean) =>
    memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, -MIN), isGuest),
    });

  it('keeps the tokens when offline — a dead network is not a dead session', async () => {
    const store = expired(false);
    const t = transport({
      refresh: async () => {
        throw new ApiError('NETWORK', 0);
      },
    });
    await expect(manager(store, t).accessToken()).rejects.toMatchObject({ code: 'NETWORK' });
    expect(store.data.get(STORAGE_KEYS.session)).toContain('refresh-7');
    expect(t.calls.guest).toHaveLength(0);
  });

  it('resumes a guest by its install id when the server rejects the refresh', async () => {
    const t = transport({
      refresh: async () => {
        throw new ApiError('TOKEN_REUSED', 401);
      },
    });
    expect(await manager(expired(true), t).accessToken()).toBe('access-2');
    expect(t.calls.guest).toEqual([
      { deviceInstallId: INSTALL, locale: 'bn', platform: 'android' },
    ]);
  });

  it('signs a full account out instead of swapping it for an empty guest', async () => {
    const store = expired(false);
    const t = transport({
      refresh: async () => {
        throw new ApiError('UNAUTHENTICATED', 401);
      },
    });
    const session = manager(store, t);
    await expect(session.accessToken()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    // And it stays signed out — the next call must not quietly start a guest.
    await expect(session.accessToken()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(manager(store, t).accessToken()).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(t.calls.guest).toHaveLength(0);
    expect(store.data.has(STORAGE_KEYS.session)).toBe(false);
  });

  it('signs a full account out when its refresh token has itself expired', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, -2 * MIN, -MIN), false),
    });
    const t = transport();
    await expect(manager(store, t).accessToken()).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(t.calls.refresh).toHaveLength(0);
    expect(t.calls.guest).toHaveLength(0);
  });

  it('starts the guest again, without a doomed refresh, when its refresh token expired', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, -2 * MIN, -MIN), true),
    });
    const t = transport();
    expect(await manager(store, t).accessToken()).toBe('access-1');
    expect(t.calls.refresh).toHaveLength(0);
  });

  it('lets the next call try again after a failure', async () => {
    let fail = true;
    const t = transport({
      refresh: async () => {
        if (fail) throw new ApiError('TIMEOUT', 0);
        return pair(9);
      },
    });
    const session = manager(expired(false), t);
    await expect(session.accessToken()).rejects.toMatchObject({ code: 'TIMEOUT' });
    fail = false;
    expect(await session.accessToken()).toBe('access-9');
  });
});

describe('forgetAccount', () => {
  it('clears the session and the signed-out flag, then the next call starts a guest', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7), false),
      [STORAGE_KEYS.signedOut]: '1',
    });
    const t = transport();
    const session = manager(store, t);

    await session.forgetAccount();

    expect(store.data.has(STORAGE_KEYS.session)).toBe(false);
    expect(store.data.has(STORAGE_KEYS.signedOut)).toBe(false);
    // The install id stays, so the new guest is still this device.
    expect(store.data.get(STORAGE_KEYS.installId)).toBe(INSTALL);
    expect(await session.accessToken()).toBe('access-1');
    expect(t.calls.guest).toEqual([
      { deviceInstallId: INSTALL, locale: 'bn', platform: 'android' },
    ]);
    expect(t.calls.refresh).toHaveLength(0);
  });

  it('drops a live cached token, so the next call does not reuse it', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7), false),
    });
    const t = transport();
    const session = manager(store, t);
    expect(await session.accessToken()).toBe('access-7');

    await session.forgetAccount();

    expect(await session.accessToken()).toBe('access-1');
    expect(t.calls.guest).toHaveLength(1);
    expect(t.calls.refresh).toHaveLength(0);
  });

  it('does not keep a refresh that finishes after the account was forgotten', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, -MIN)),
    });
    let release: (tokens: TokenPair) => void = () => undefined;
    let started: () => void = () => undefined;
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve;
    });
    const t = transport({
      refresh: () => {
        started();
        return new Promise<TokenPair>((resolve) => {
          release = resolve;
        });
      },
    });
    const session = manager(store, t);
    const first = session.accessToken();
    await startedPromise;
    await session.forgetAccount();
    release(pair(1));
    await first;

    expect(store.data.has(STORAGE_KEYS.session)).toBe(false);
    expect(store.data.has(STORAGE_KEYS.signedOut)).toBe(false);
    expect(await session.accessToken()).toBe('access-2');
    expect(t.calls.guest).toEqual([
      { deviceInstallId: INSTALL, locale: 'bn', platform: 'android' },
    ]);
  });

  it('deletes a token write that was already in flight when the account was forgotten', async () => {
    const store = memoryStore({
      [STORAGE_KEYS.installId]: INSTALL,
      [STORAGE_KEYS.session]: stored(pair(7, 30_000)),
    });
    let releaseWrite: () => void = () => undefined;
    let entered: () => void = () => undefined;
    const enteredPromise = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const rawSet = store.set.bind(store);
    store.set = async (key, value) => {
      // The rotated token. The install id was already stored, so this is the save.
      if (key === STORAGE_KEYS.session && value.includes('access-1')) {
        entered();
        await new Promise<void>((resolve) => {
          releaseWrite = resolve;
        });
      }
      await rawSet(key, value);
    };
    const t = transport();
    const session = manager(store, t);
    const first = session.accessToken();
    await enteredPromise;
    await session.forgetAccount();
    releaseWrite();
    await first;

    expect(store.data.has(STORAGE_KEYS.session)).toBe(false);
    expect(store.data.has(STORAGE_KEYS.signedOut)).toBe(false);
  });
});
