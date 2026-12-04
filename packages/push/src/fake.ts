import type { PushMessage, PushSender, PushTicket } from './expo.js';

/**
 * An in-memory `PushSender` for tests — no test reaches Expo (T-055a).
 *
 * It records every message, answers `dead_token` for a token in `deadTokens`, and
 * answers `unavailable` for everything while `down` is set, which is how a test drives
 * the dispatcher's dead-token pruning and its outage path.
 */
export interface FakePushSender extends PushSender {
  readonly sent: PushMessage[];
  readonly deadTokens: Set<string>;
  down: boolean;
}

export function createFakePushSender(): FakePushSender {
  let n = 0;
  const fake: FakePushSender = {
    sent: [],
    deadTokens: new Set(),
    down: false,
    async send(messages) {
      return messages.map((m): PushTicket => {
        if (fake.down) return { kind: 'unavailable' };
        if (fake.deadTokens.has(m.to)) return { kind: 'dead_token' };
        fake.sent.push(m);
        n += 1;
        return { kind: 'ok', id: `fake-ticket-${n}` };
      });
    },
  };
  return fake;
}
