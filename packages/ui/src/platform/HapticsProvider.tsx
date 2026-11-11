import { createContext, useContext, type ReactNode } from 'react';
import type { HapticToken } from '@boro/tokens';

/**
 * Haptics are a device capability, so the implementation is injected rather than
 * imported: `packages/ui` is ring 4 and must not reach for `expo-haptics`, which is
 * a ring-3 adapter concern (CLAUDE.md §3.3, "Call SSLCOMMERZ / Azure / Play → an
 * adapter"). `apps/mobile` supplies one; Storybook and tests get the default no-op.
 */
export type PlayHaptic = (token: HapticToken) => void;

const noop: PlayHaptic = () => undefined;

export const HapticsContext = createContext<PlayHaptic>(noop);

export function HapticsProvider({
  play,
  children,
}: {
  readonly play: PlayHaptic;
  readonly children: ReactNode;
}): ReactNode {
  return <HapticsContext.Provider value={play}>{children}</HapticsContext.Provider>;
}

export function useHaptics(): PlayHaptic {
  return useContext(HapticsContext);
}
