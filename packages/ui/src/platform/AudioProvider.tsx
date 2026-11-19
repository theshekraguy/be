import { createContext, useContext, useMemo, type ReactNode } from 'react';

/**
 * Playback is a device capability, so it is injected rather than imported.
 * `packages/ui` must not reach for `expo-audio` — that is a ring-3 adapter
 * (CLAUDE.md §3.3, the same reason haptics are injected). T-027b wires the real
 * player in the app. Storybook and tests get the inert default, which resolves
 * without playing anything.
 */
export interface AudioPlayback {
  readonly play: (uri: string) => Promise<void>;
  readonly stop: () => void;
}

const inert: AudioPlayback = {
  play: () => Promise.resolve(),
  stop: () => undefined,
};

export const AudioContext = createContext<AudioPlayback>(inert);

export function AudioProvider({
  play,
  stop,
  children,
}: {
  readonly play: AudioPlayback['play'];
  readonly stop: AudioPlayback['stop'];
  readonly children: ReactNode;
}): ReactNode {
  const value = useMemo<AudioPlayback>(() => ({ play, stop }), [play, stop]);
  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

export function useAudio(): AudioPlayback {
  return useContext(AudioContext);
}
