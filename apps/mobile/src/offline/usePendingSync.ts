/**
 * Whether numbers on screen are provisional — `05 §8.3`, P108. True while the outbox
 * holds work done offline that the server has not applied yet; the screen marks its
 * status numbers with the syncing dot until then.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEVICE_READ } from '../net/connectivity';
import { onOutboxChange, pendingOutboxCount } from './outboxSync';

export const PENDING_SYNC_KEY = ['outbox', 'pending'] as const;

export function usePendingSync(): boolean {
  const pending = useQuery({
    queryKey: PENDING_SYNC_KEY,
    queryFn: pendingOutboxCount,
    // No database (Expo web, a failed open): nothing can be pending, so no dot.
    retry: false,
    meta: DEVICE_READ,
  });
  const { refetch } = pending;
  useEffect(() => onOutboxChange(() => void refetch()), [refetch]);
  return (pending.data ?? 0) > 0;
}
