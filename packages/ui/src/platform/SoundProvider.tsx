import { createContext, useContext, type ReactNode } from 'react';

/**
 * Sounds a `packages/ui` component plays itself, without a haptic to ride on
 * (`25 §5`). The moments that have a haptic get their sound from the haptics
 * call instead, in the app's adapter.
 */
export type UiSound = 'sheetOpen' | 'sheetClose';

/**
 * Playback is a device capability, so it is injected, like haptics: this ring
 * must not import `expo-audio` (CLAUDE.md §3.3). `apps/mobile` supplies it and
 * applies the learner's "Sound effects" setting; Storybook and tests get silence.
 */
export type PlaySound = (sound: UiSound) => void;

const silent: PlaySound = () => undefined;

export const SoundContext = createContext<PlaySound>(silent);

export function SoundProvider({
  play,
  children,
}: {
  readonly play: PlaySound;
  readonly children: ReactNode;
}): ReactNode {
  return <SoundContext.Provider value={play}>{children}</SoundContext.Provider>;
}

export function useSound(): PlaySound {
  return useContext(SoundContext);
}
