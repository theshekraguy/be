import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import {
  createAccount,
  findRefreshToken,
  findSessionUser,
  findUserByEmail,
  findUserById,
  findUserByIdentity,
  insertRefreshToken,
  revokeAllSessions,
  revokeRefreshFamily,
  rotateRefreshToken,
  upsertDevice,
  type NewAccount,
} from '../queries/auth.js';

/**
 * T-019's identity queries against a REAL Postgres; skips loudly without one.
 *
 * `apps/api`'s `auth.spec.ts` drives these through HTTP, but coverage is per package,
 * and some properties are only visible here: that a failed `createAccount` leaves no
 * half-made `users` row behind, that a second rotation of one token is refused by
 * the UPDATE's guard rather than by the service, and that revocation stays inside
 * its family.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('authQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const ISO = (ms = Date.now()): string => new Date(ms).toISOString();
const DAY = 24 * 3600_000;
const email = (): string => `q-${randomUUID()}@example.com`;
const hash = (s: string): Uint8Array => new Uint8Array(createHash('sha256').update(s).digest());

const account = (over: Partial<NewAccount> = {}): NewAccount => {
  const e = over.email ?? email();
  return {
    email: e,
    passwordHash: 'not-a-real-hash',
    emailVerifiedAt: null,
    displayName: 'ইলিশ',
    uiLocale: 'bn-BD',
    identity: { provider: 'email', providerUid: e },
    ...over,
  };
};

describeDb('auth queries', () => {
  let db: Database;

  beforeAll(() => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
  });

  afterAll(async () => {
    // No teardown: a learner row cannot be deleted while the append-only trigger
    // rejects its cascades (DBQ5, `06 §17`). Every test uses fresh ids instead.
  });

  async function newUser(): Promise<string> {
    const r = await createAccount(db, account());
    if (r.kind !== 'created') throw new Error(`setup: ${r.kind}`);
    return r.userId;
  }

  async function newSession(
    userId: string,
    familyId: string = randomUUID(),
  ): Promise<{ token: string; familyId: string; deviceId: string; installId: string }> {
    const installId = randomUUID();
    const deviceId = await upsertDevice(db, { installId, userId, seenAt: ISO() });
    const token = randomUUID();
    await insertRefreshToken(db, {
      userId,
      familyId,
      tokenHash: hash(token),
      deviceId,
      issuedAt: ISO(),
      expiresAt: ISO(Date.now() + 90 * DAY),
    });
    return { token, familyId, deviceId, installId };
  }

  describe('createAccount', () => {
    it('creates the user, profile, settings and identity together', async () => {
      const a = account();
      const r = await createAccount(db, a);
      expect(r.kind).toBe('created');
      if (r.kind !== 'created') return;

      const profile = await findSessionUser(db, r.userId);
      expect(profile).toMatchObject({
        id: r.userId,
        email: a.email,
        displayName: 'ইলিশ',
        uiLocale: 'bn-BD',
        band: 'beginner',
        learningGoal: null,
        placementComplete: false,
        isMinor: false,
      });
      expect((await findUserByIdentity(db, 'email', a.email as string))?.id).toBe(r.userId);
    });

    it('reports a taken email in any case — citext, not lower()', async () => {
      const a = account();
      await createAccount(db, a);
      const again = await createAccount(
        db,
        account({ email: (a.email as string).toUpperCase(), identity: a.identity }),
      );
      expect(again).toEqual({ kind: 'email_taken' });
    });

    it('reports a taken identity and rolls the new user back with it', async () => {
      const sub = `g-${randomUUID()}`;
      await createAccount(db, account({ identity: { provider: 'google', providerUid: sub } }));

      const second = account({ identity: { provider: 'google', providerUid: sub } });
      expect(await createAccount(db, second)).toEqual({ kind: 'identity_taken' });
      // The `users` insert had succeeded inside the transaction; it must be gone.
      expect(await findUserByEmail(db, second.email as string)).toBeNull();
    });
  });

  describe('lookups', () => {
    it('find a user by email (case-insensitive), id and identity; null when unknown', async () => {
      const a = account();
      const r = await createAccount(db, a);
      if (r.kind !== 'created') throw new Error(r.kind);

      const byEmail = await findUserByEmail(db, (a.email as string).toUpperCase());
      expect(byEmail).toMatchObject({ id: r.userId, status: 'active', tokenVersion: 1 });
      expect((await findUserById(db, r.userId))?.id).toBe(r.userId);

      expect(await findUserByEmail(db, email())).toBeNull();
      expect(await findUserById(db, randomUUID())).toBeNull();
      expect(await findUserByIdentity(db, 'google', 'nobody')).toBeNull();
      expect(await findSessionUser(db, randomUUID())).toBeNull();
    });
  });

  describe('devices', () => {
    it('an install id is one row that follows whoever signs in on it', async () => {
      const first = await newUser();
      const second = await newUser();
      const installId = randomUUID();
      const a = await upsertDevice(db, { installId, userId: first, seenAt: ISO() });
      const b = await upsertDevice(db, { installId, userId: second, seenAt: ISO() });
      expect(b).toBe(a);

      const token = randomUUID();
      await insertRefreshToken(db, {
        userId: second,
        familyId: randomUUID(),
        tokenHash: hash(token),
        deviceId: b,
        issuedAt: ISO(),
        expiresAt: ISO(Date.now() + DAY),
      });
      expect((await findRefreshToken(db, hash(token)))?.deviceInstallId).toBe(installId);
    });
  });

  describe('refresh tokens', () => {
    it('are found by hash with their device; an unknown hash is null', async () => {
      const user = await newUser();
      const s = await newSession(user);
      const row = await findRefreshToken(db, hash(s.token));
      expect(row).toMatchObject({
        userId: user,
        familyId: s.familyId,
        deviceId: s.deviceId,
        deviceInstallId: s.installId,
        rotatedAt: null,
        revokedAt: null,
      });
      expect(await findRefreshToken(db, hash('never issued'))).toBeNull();
    });

    it('rotate once; a second rotation of the same token is refused by the UPDATE', async () => {
      const user = await newUser();
      const s = await newSession(user);
      const old = await findRefreshToken(db, hash(s.token));
      if (old === null) throw new Error('setup');

      const next = (t: string): Parameters<typeof rotateRefreshToken>[2] => ({
        userId: user,
        familyId: s.familyId,
        tokenHash: hash(t),
        deviceId: s.deviceId,
        issuedAt: ISO(),
        expiresAt: ISO(Date.now() + DAY),
      });
      expect(await rotateRefreshToken(db, old.id, next('second'))).toBe(true);
      expect(await rotateRefreshToken(db, old.id, next('third'))).toBe(false);

      expect((await findRefreshToken(db, hash(s.token)))?.rotatedAt).not.toBeNull();
      expect(await findRefreshToken(db, hash('second'))).not.toBeNull();
      // The refused rotation inserted nothing: its transaction rolled back.
      expect(await findRefreshToken(db, hash('third'))).toBeNull();
    });

    it('revoking a family leaves the user’s other families alone', async () => {
      const user = await newUser();
      const phone = await newSession(user);
      const tablet = await newSession(user);

      await revokeRefreshFamily(db, phone.familyId, 'logout', ISO());
      expect((await findRefreshToken(db, hash(phone.token)))?.revokedAt).not.toBeNull();
      expect((await findRefreshToken(db, hash(tablet.token)))?.revokedAt).toBeNull();
    });

    it('revoking all sessions revokes every family and bumps token_version once', async () => {
      const user = await newUser();
      const other = await newUser();
      const a = await newSession(user);
      const b = await newSession(user);
      const bystander = await newSession(other);

      await revokeAllSessions(db, user, 'logout_all', ISO());
      expect((await findRefreshToken(db, hash(a.token)))?.revokedAt).not.toBeNull();
      expect((await findRefreshToken(db, hash(b.token)))?.revokedAt).not.toBeNull();
      expect((await findUserById(db, user))?.tokenVersion).toBe(2);

      expect((await findRefreshToken(db, hash(bystander.token)))?.revokedAt).toBeNull();
      expect((await findUserById(db, other))?.tokenVersion).toBe(1);
    });
  });
});
