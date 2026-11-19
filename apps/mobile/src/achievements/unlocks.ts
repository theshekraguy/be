/**
 * One toast per newly unlocked achievement, in the order the server listed
 * the ids. `achievementsUnlocked` carries ids, not keys (GQ22); the catalogue
 * from `GET /v1/achievements` is the map.
 *
 * An id with no row, a row whose key has no title in the catalogue, or a
 * repeated id is dropped. Mobile has no structured logger yet (`analytics.ts`
 * notes T-005), so the drop is silent — there is nowhere to report it.
 */
import { bn, type BnKey } from '@boro/i18n';
import type { Achievement } from '@boro/schemas';

export type UnlockRow = Pick<Achievement, 'id' | 'key' | 'category' | 'tier'>;

export interface MappedUnlock {
  readonly id: string;
  readonly key: string;
  readonly category: Achievement['category'];
  readonly tier: Achievement['tier'];
  readonly titleKey: BnKey;
}

/** `achievement.<slug>.title` / `.desc`, or null when this build has no copy. */
export function achievementTextKey(slug: string, part: 'title' | 'desc'): BnKey | null {
  const key = `achievement.${slug}.${part}`;
  if (!Object.prototype.hasOwnProperty.call(bn, key)) return null;
  return key as BnKey;
}

/**
 * Ids the catalogue can name, in `ids` order. A repeated id is shown once.
 *
 * TODO(spec): the complete response is not documented as unique. A duplicate
 * is dropped so one unlock cannot toast twice.
 */
export function mapUnlocks(ids: readonly string[], rows: readonly UnlockRow[]): MappedUnlock[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const out: MappedUnlock[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const row = byId.get(id);
    if (row === undefined) continue;
    const titleKey = achievementTextKey(row.key, 'title');
    if (titleKey === null) continue;
    out.push({
      id: row.id,
      key: row.key,
      category: row.category,
      tier: row.tier,
      titleKey,
    });
  }
  return out;
}

export interface ToastQueue<T> {
  readonly current: T | null;
  readonly rest: readonly T[];
}

/** The first item is showing. An empty list shows nothing. */
export function toastQueue<T>(items: readonly T[]): ToastQueue<T> {
  const first = items[0];
  if (first === undefined) return { current: null, rest: [] };
  return { current: first, rest: items.slice(1) };
}

/** Drop the item on screen and show the next one. */
export function advanceToast<T>(queue: ToastQueue<T>): ToastQueue<T> {
  return toastQueue(queue.rest);
}
