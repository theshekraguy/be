/**
 * The haptics adapter. `packages/ui` takes a `play` function rather than importing
 * a device module (CLAUDE.md §3.3), and this is the implementation it gets.
 *
 * MVP: inert. The per-token iOS/Android patterns in `04 §5`'s `haptics` table need
 * `expo-haptics` and, for the Android `pattern` entries, a vibration sequence —
 * neither is in `20 §2`'s scope, and a wrong pattern is worse than none. The token
 * still arrives here, so the mapping is one file to fill in later.
 */
import type { PlayHaptic } from '@boro/ui';

export const playHaptic: PlayHaptic = () => {
  // Silence is the correct fallback: a haptic is never load-bearing for progress.
};
