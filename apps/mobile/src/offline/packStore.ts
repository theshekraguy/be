/**
 * Where downloaded lesson packs live on the device (`05 §8.4`, I2). Two
 * implementations of one small interface: SQLite on the phone, and a Map for tests
 * (and anywhere SQLite cannot open). The download logic in `packSync.ts` only sees
 * the interface.
 */
import { eq } from 'drizzle-orm';
import type { OfflineDb } from './db/client';
import { offlinePacks } from './db/schema';

export interface StoredPack {
  readonly unitId: string;
  readonly packId: string;
  readonly sha256: string;
  readonly version: number;
  readonly sizeBytes: number;
  /** Canonical JSON exactly as downloaded and verified. */
  readonly body: string;
  /** Epoch milliseconds. */
  readonly downloadedAt: number;
  readonly lastOpenedAt: number | null;
  readonly pinned: boolean;
}

/** A pack without its body — what listing and pruning need. */
export type StoredPackMeta = Omit<StoredPack, 'body'>;

export interface PackStore {
  get(unitId: string): Promise<StoredPack | null>;
  /** Replaces the unit's pack, if any: one pack per unit. */
  put(pack: StoredPack): Promise<void>;
  remove(unitId: string): Promise<void>;
  list(): Promise<StoredPackMeta[]>;
  markOpened(unitId: string, atMs: number): Promise<void>;
  setPinned(unitId: string, pinned: boolean): Promise<void>;
}

const meta = {
  unitId: offlinePacks.unitId,
  packId: offlinePacks.packId,
  sha256: offlinePacks.sha256,
  version: offlinePacks.version,
  sizeBytes: offlinePacks.sizeBytes,
  downloadedAt: offlinePacks.downloadedAt,
  lastOpenedAt: offlinePacks.lastOpenedAt,
  pinned: offlinePacks.pinned,
};

export function sqlitePackStore(db: () => Promise<OfflineDb>): PackStore {
  return {
    async get(unitId) {
      const rows = await (
        await db()
      )
        .select()
        .from(offlinePacks)
        .where(eq(offlinePacks.unitId, unitId));
      return rows[0] ?? null;
    },
    async put(pack) {
      await (
        await db()
      )
        .insert(offlinePacks)
        .values(pack)
        .onConflictDoUpdate({
          target: offlinePacks.unitId,
          set: {
            packId: pack.packId,
            sha256: pack.sha256,
            version: pack.version,
            sizeBytes: pack.sizeBytes,
            body: pack.body,
            downloadedAt: pack.downloadedAt,
            lastOpenedAt: pack.lastOpenedAt,
            pinned: pack.pinned,
          },
        });
    },
    async remove(unitId) {
      await (await db()).delete(offlinePacks).where(eq(offlinePacks.unitId, unitId));
    },
    async list() {
      return (await db()).select(meta).from(offlinePacks);
    },
    async markOpened(unitId, atMs) {
      await (
        await db()
      )
        .update(offlinePacks)
        .set({ lastOpenedAt: atMs })
        .where(eq(offlinePacks.unitId, unitId));
    },
    async setPinned(unitId, pinned) {
      await (
        await db()
      )
        .update(offlinePacks)
        .set({ pinned })
        .where(eq(offlinePacks.unitId, unitId));
    },
  };
}

export function memoryPackStore(): PackStore {
  const packs = new Map<string, StoredPack>();
  const update = (unitId: string, patch: Partial<StoredPack>): void => {
    const p = packs.get(unitId);
    if (p !== undefined) packs.set(unitId, { ...p, ...patch });
  };
  return {
    get: async (unitId) => packs.get(unitId) ?? null,
    put: async (pack) => {
      packs.set(pack.unitId, pack);
    },
    remove: async (unitId) => {
      packs.delete(unitId);
    },
    list: async () =>
      [...packs.values()].map((p) => ({
        unitId: p.unitId,
        packId: p.packId,
        sha256: p.sha256,
        version: p.version,
        sizeBytes: p.sizeBytes,
        downloadedAt: p.downloadedAt,
        lastOpenedAt: p.lastOpenedAt,
        pinned: p.pinned,
      })),
    markOpened: async (unitId, atMs) => update(unitId, { lastOpenedAt: atMs }),
    setPinned: async (unitId, pinned) => update(unitId, { pinned }),
  };
}
