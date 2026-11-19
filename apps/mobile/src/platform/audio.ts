/**
 * The audio adapter. `packages/ui` takes `play` and `stop` rather than importing
 * a device module (CLAUDE.md §3.3), and this is the implementation it gets.
 *
 * One clip at a time: a lesson item has one prompt, and a new `play` stops the
 * previous one. `play` resolves when the clip finishes and rejects when the
 * player reports an error, which is what `AudioButton` turns into its error state.
 */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

interface Settle {
  readonly resolve: () => void;
  readonly reject: (err: unknown) => void;
}

let player: AudioPlayer | null = null;
let settle: Settle | null = null;
let subscription: { remove: () => void } | null = null;

function release(kind: 'resolve' | 'reject', err?: unknown): void {
  const pending = settle;
  settle = null;
  subscription?.remove();
  subscription = null;
  const current = player;
  player = null;
  current?.remove();
  if (pending === null) return;
  if (kind === 'reject') pending.reject(err ?? new Error('audio'));
  else pending.resolve();
}

/** Stops the current clip. Resolves a `play` that was still in flight — stopping is not a failure. */
export function stopClip(): void {
  if (player === null && settle === null) return;
  release('resolve');
}

/**
 * Plays `uri` from the start. The promise settles when playback finishes, when
 * `stopClip` runs, or when the player reports an error. The error text stays
 * here: it can contain the URL, and the button only needs to know it failed.
 */
export function playClip(uri: string): Promise<void> {
  stopClip();
  return new Promise((resolve, reject) => {
    try {
      const next = createAudioPlayer(uri);
      player = next;
      settle = { resolve, reject };
      subscription = next.addListener('playbackStatusUpdate', (status) => {
        if (status.error !== null && status.error.length > 0) {
          release('reject');
          return;
        }
        if (status.didJustFinish) release('resolve');
      });
      next.play();
    } catch (err) {
      const current = player;
      player = null;
      settle = null;
      subscription?.remove();
      subscription = null;
      current?.remove();
      reject(err instanceof Error ? err : new Error('audio'));
    }
  });
}
