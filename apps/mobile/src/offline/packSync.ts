/**
 * Downloading, verifying, reading, pruning and removing unit packs — `05 §8.4`, `03 PA-6`, I2,
 * `24 §5` P96/P97/P109. Everything that touches the outside world is injected (`PackDeps`),
 * so the rules here run in Vitest with no network, no SQLite and no Expo.
 *
 * The rule that matters: **nothing unverified is ever stored or served.** A body whose
 * SHA-256 is not the manifest's is dropped (`CONTENT_PACK_CHECKSUM_MISMATCH`, never a
 * half-install), and a stored pack is re-hashed before it is read, so a corrupted file
 * reads as "not downloaded" rather than as a broken lesson.
 */
import { C } from '@boro/learning-engine';
import { LessonPackContent, type LessonPackManifest } from '@boro/schemas';
import type { Emitter } from '@boro/analytics';
import { ApiError } from '../api/errors';
import type { PackStore, StoredPackMeta } from './packStore';

export interface PackDeps {
  readonly store: PackStore;
  readonly fetchManifest: (unitId: string) => Promise<LessonPackManifest>;
  /** The body at the manifest's `url`, as text — the exact bytes the server hashed. */
  readonly fetchBody: (url: string) => Promise<string>;
  /** Lower-case hex SHA-256 of the text's UTF-8 bytes. */
  readonly sha256: (text: string) => Promise<string>;
  /** Epoch milliseconds. */
  readonly now: () => number;
  readonly emit: Emitter['emit'];
}

export type PackSyncResult =
  | { readonly kind: 'up_to_date'; readonly pack: StoredPackMeta }
  | { readonly kind: 'downloaded'; readonly pack: StoredPackMeta; readonly replaced: boolean };

/**
 * Makes the device hold the unit's current pack. A pack already matching the
 * manifest's hash is left alone; otherwise the new one is downloaded, verified and
 * swapped in — the old one stays until the new one has passed, so a failed update
 * never leaves the unit with nothing.
 */
export async function syncUnitPack(unitId: string, deps: PackDeps): Promise<PackSyncResult> {
  const manifest = await deps.fetchManifest(unitId);
  const existing = await deps.store.get(unitId);
  if (existing !== null && existing.sha256 === manifest.sha256) {
    return { kind: 'up_to_date', pack: metaOf(existing) };
  }

  const body = await deps.fetchBody(manifest.url);
  if ((await deps.sha256(body)) !== manifest.sha256) {
    deps.emit('offline.pack_rejected', { reason: 'checksum' });
    throw new ApiError('CONTENT_PACK_CHECKSUM_MISMATCH', 0);
  }
  // A body that hashes right but is not the pack the manifest named is our bug, not
  // a transfer error: it is still never stored.
  const content = parsePack(body);
  if (content === null || content.packId !== manifest.packId || content.unitId !== unitId) {
    deps.emit('offline.pack_rejected', { reason: 'contract' });
    throw new ApiError('INTERNAL', 0);
  }

  const pack = {
    unitId,
    packId: manifest.packId,
    sha256: manifest.sha256,
    version: manifest.version,
    sizeBytes: manifest.sizeBytes,
    body,
    downloadedAt: deps.now(),
    // A newer version of a unit the learner already had keeps its recency.
    lastOpenedAt: existing?.lastOpenedAt ?? null,
    pinned: existing?.pinned ?? false,
  };
  await deps.store.put(pack);
  deps.emit('offline.pack_downloaded', {
    sizeBytes: manifest.sizeBytes,
    version: manifest.version,
    replaced: existing !== null,
  });
  return { kind: 'downloaded', pack: metaOf(pack), replaced: existing !== null };
}

/**
 * The unit's pack for playing offline, or null when there is none to trust. Re-hashed
 * on read; a pack that no longer matches its hash is removed. Opening counts as use
 * for pruning.
 */
export async function openUnitPack(
  unitId: string,
  deps: Pick<PackDeps, 'store' | 'sha256' | 'now' | 'emit'>,
): Promise<LessonPackContent | null> {
  const stored = await deps.store.get(unitId);
  if (stored === null) return null;
  const content =
    (await deps.sha256(stored.body)) === stored.sha256 ? parsePack(stored.body) : null;
  if (content === null) {
    deps.emit('offline.pack_rejected', { reason: 'corrupt' });
    await deps.store.remove(unitId);
    return null;
  }
  await deps.store.markOpened(unitId, deps.now());
  return content;
}

/**
 * `03 PA-6`: packs idle for `offline.packPruneAfterDays`. Idle is counted from the
 * last open, or the download if never opened (P97). Nothing is exempt: the pin was
 * dropped (P109), and the learner can download a unit again. Pure.
 */
export function packsToPrune(packs: readonly StoredPackMeta[], nowMs: number): string[] {
  const maxIdleMs = C.offline.packPruneAfterDays * 86_400_000;
  return packs
    .filter((p) => nowMs - (p.lastOpenedAt ?? p.downloadedAt) > maxIdleMs)
    .map((p) => p.unitId);
}

export async function prunePacks(
  deps: Pick<PackDeps, 'store' | 'now' | 'emit'>,
): Promise<string[]> {
  const stale = packsToPrune(await deps.store.list(), deps.now());
  for (const unitId of stale) await deps.store.remove(unitId);
  if (stale.length > 0) deps.emit('offline.pack_pruned', { count: stale.length });
  return stale;
}

/**
 * The learner's "remove download" (P109), to free the space before the idle prune
 * would. Queued answers live in the outbox, not the pack, so removing it never loses
 * unsynced work.
 */
export async function removePack(
  unitId: string,
  deps: Pick<PackDeps, 'store' | 'emit'>,
): Promise<void> {
  const stored = await deps.store.get(unitId);
  if (stored === null) return;
  await deps.store.remove(unitId);
  deps.emit('offline.pack_removed', { sizeBytes: stored.sizeBytes });
}

function parsePack(body: string): LessonPackContent | null {
  try {
    const parsed = LessonPackContent.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function metaOf(p: StoredPackMeta & { readonly body?: string }): StoredPackMeta {
  return {
    unitId: p.unitId,
    packId: p.packId,
    sha256: p.sha256,
    version: p.version,
    sizeBytes: p.sizeBytes,
    downloadedAt: p.downloadedAt,
    lastOpenedAt: p.lastOpenedAt,
    pinned: p.pinned,
  };
}
