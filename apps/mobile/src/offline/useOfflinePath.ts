/**
 * The path and the next lesson as this device knows them while offline work is unsent
 * (I2) — the hook over `pathMirror.ts`. It reads the outbox again whenever something
 * is queued or a sync runs (`onOutboxChange`), so finishing a lesson offline opens the
 * next one at once, and a sync hands the path back to the server.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PathResponse } from '@boro/schemas';
import { DEVICE_READ } from '../net/connectivity';
import { onOutboxChange, pendingOutboxRows } from './outboxSync';
import {
  lessonsCompletedOffline,
  nextLessonWithOffline,
  withOfflineCompletions,
} from './pathMirror';

export const OFFLINE_COMPLETIONS_KEY = ['outbox', 'offline-completions'] as const;

const NONE: ReadonlySet<string> = new Set();

/** Lessons finished on this device whose completion the server has not had yet. */
export function useOfflineCompletions(): ReadonlySet<string> {
  const completions = useQuery({
    queryKey: OFFLINE_COMPLETIONS_KEY,
    queryFn: async () => lessonsCompletedOffline(await pendingOutboxRows()),
    // No database (Expo web, a failed open): nothing was queued, so nothing to add.
    retry: false,
    // The outbox is local: there is no network to save, and staleness would relock.
    staleTime: 0,
    meta: DEVICE_READ,
  });
  const { refetch } = completions;
  useEffect(() => onOutboxChange(() => void refetch()), [refetch]);
  return completions.data ?? NONE;
}

/** `GET /v1/learn/path`'s last answer with this device's unsent completions applied. */
export function useOfflinePath(path: PathResponse | undefined): {
  readonly path: PathResponse | undefined;
  readonly nextLessonId: (serverNext: string | null) => string | null;
} {
  const completed = useOfflineCompletions();
  const devicePath = path === undefined ? undefined : withOfflineCompletions(path, completed);
  return {
    path: devicePath,
    nextLessonId: (serverNext) => nextLessonWithOffline(serverNext, devicePath, completed),
  };
}
