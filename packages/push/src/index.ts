/**
 * `packages/push` — ring 3: push delivery behind one interface (`05 §12`, `05 §13`, T-055a).
 * The dispatcher in `apps/api` decides what to send; this only delivers it.
 */
export { EXPO_MAX_BATCH, EXPO_PUSH_URL, createExpoPushSender } from './expo.js';
export type {
  ExpoPushConfig,
  FetchLike,
  HttpResponseLike,
  PushMessage,
  PushSender,
  PushTicket,
} from './expo.js';
export { createFakePushSender } from './fake.js';
export type { FakePushSender } from './fake.js';
