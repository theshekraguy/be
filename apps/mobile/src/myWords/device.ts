/**
 * My Words on this device — the Expo and SQLite adapters the list screen uses so it
 * opens with the radio off (I2, P147). The rules are pure, in `state.ts`.
 *
 * Every successful first page is kept (`read_cache`), with the learner it belongs to.
 * Offline, the screen shows that copy, with the captures still in the outbox on top.
 * Neither read nor write may break the screen: no database (Expo web, a failed open)
 * is simply no copy.
 */
import type { MyWord, MyWordListResponse } from '@boro/schemas';
import { offlineDb } from '../offline/db/client';
import { pendingOutboxRows } from '../offline/outboxSync';
import { sqliteReadCache } from '../offline/readCache';
import { MY_WORDS_READ_CACHE_KEY, myWordsCopyFor, queuedCaptures } from './state';

const cache = sqliteReadCache(offlineDb);

/** Keeps the list's first page as this learner's offline copy. Never throws. */
export async function keepMyWordsCopy(
  userId: string | null,
  page: MyWordListResponse,
): Promise<void> {
  if (userId === null) return;
  try {
    await cache.put(MY_WORDS_READ_CACHE_KEY, { userId, value: page, savedAt: Date.now() });
  } catch {
    // No device database: the screen simply has no copy offline next time.
  }
}

export interface MyWordsOnDevice {
  /** The last first page this learner fetched, or null when there is none to show. */
  readonly copy: MyWord[] | null;
  /** Captures made offline and not yet sent, newest first. */
  readonly queued: MyWord[];
}

export async function readMyWordsOnDevice(userId: string | null): Promise<MyWordsOnDevice> {
  const [copy, queued] = await Promise.all([
    cache.get(MY_WORDS_READ_CACHE_KEY).catch(() => null),
    pendingOutboxRows().catch(() => []),
  ]);
  return { copy: myWordsCopyFor(copy, userId), queued: queuedCaptures(queued) };
}
