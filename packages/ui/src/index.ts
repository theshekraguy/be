/**
 * `packages/ui` — ring 4. The design system's components.
 *
 * Feature code imports from here, never from `@boro/tokens` directly: a raw token in
 * a feature is how a magic colour or spacing gets in (R5).
 */
export { ThemeProvider, ThemeContext } from './theme/ThemeProvider.js';
export type { ThemeProviderProps } from './theme/ThemeProvider.js';
export { useTheme, useColor } from './theme/useTheme.js';
export type { Appearance, Theme } from './theme/types.js';

export { HapticsProvider, HapticsContext, useHaptics } from './platform/HapticsProvider.js';
export type { PlayHaptic } from './platform/HapticsProvider.js';

export { Text } from './primitives/Text.js';
export type { TextProps } from './primitives/Text.js';
export { Box, spaceAt } from './primitives/Box.js';
export type { BoxProps, SpaceIndex } from './primitives/Box.js';
export { Stack, HStack, Spacer, Divider } from './primitives/Stack.js';
export type { StackProps, SpacerProps, DividerProps } from './primitives/Stack.js';
export { Pressable } from './primitives/Pressable.js';
export type { PressableProps } from './primitives/Pressable.js';
export { Skeleton, TextSkeleton } from './primitives/Skeleton.js';
export type { SkeletonProps, TextSkeletonProps } from './primitives/Skeleton.js';
export { Icon, ICONS, ICON_SIZES } from './primitives/Icon.js';
export type { IconProps, IconName, IconSize } from './primitives/Icon.js';

export { Button } from './controls/Button.js';
export type { ButtonProps, ButtonVariant, ButtonSize } from './controls/Button.js';

export { Card } from './containers/Card.js';
export type { CardProps } from './containers/Card.js';

export { splitScriptRuns, hasBangla } from './text/script.js';
export type { Script, ScriptRun } from './text/script.js';

export { detectLiteMode } from './perf/liteMode.js';
export type { DeviceInfo } from './perf/liteMode.js';
