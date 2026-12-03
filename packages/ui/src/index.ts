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
export { SoundProvider, SoundContext, useSound } from './platform/SoundProvider.js';
export type { PlaySound, UiSound } from './platform/SoundProvider.js';
export { AudioProvider, AudioContext, useAudio } from './platform/AudioProvider.js';
export type { AudioPlayback } from './platform/AudioProvider.js';

export { LocaleProvider, LocaleContext, useLocale } from './i18n/LocaleProvider.js';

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

export { HilsaMark, HILSA_PATH, HILSA_VIEWBOX } from './illustration/HilsaMark.js';
export type { HilsaMarkProps } from './illustration/HilsaMark.js';
export { Mascot, MASCOT_SIZES } from './illustration/Mascot.js';
export type { MascotArt, MascotProps, MascotSize } from './illustration/Mascot.js';
export { PopIn } from './motion/PopIn.js';
export type { PopInProps, PopInKind } from './motion/PopIn.js';
export { CountUp, useCountUp, countAt, decelerate } from './motion/CountUp.js';
export type { CountUpProps, CountUpTiming } from './motion/CountUp.js';

export { Button } from './controls/Button.js';
export type { ButtonProps, ButtonVariant, ButtonSize } from './controls/Button.js';

export { Card } from './containers/Card.js';
export type { CardProps } from './containers/Card.js';
export { Toast } from './containers/Toast.js';
export type { ToastProps } from './containers/Toast.js';
export { BottomSheet } from './containers/BottomSheet.js';
export type { BottomSheetProps } from './containers/BottomSheet.js';
export { Banner } from './containers/Banner.js';
export type { BannerProps } from './containers/Banner.js';
export { ListRow } from './containers/ListRow.js';
export type { ListRowProps } from './containers/ListRow.js';
export { TabBar } from './navigation/TabBar.js';
export type { TabBarItem, TabBarProps } from './navigation/TabBar.js';
export { NavBar, StatusChip, TopBar } from './navigation/Bars.js';
export type { NavBarProps, StatusChipProps, TopBarProps } from './navigation/Bars.js';
export { ExplainSheet } from './containers/ExplainSheet.js';
export type {
  ExplainSheetProps,
  ExplainSheetExplanation,
  ExplainSheetStatus,
} from './containers/ExplainSheet.js';

export { splitScriptRuns, hasBangla } from './text/script.js';
export type { Script, ScriptRun } from './text/script.js';

export { detectLiteMode } from './perf/liteMode.js';
export type { DeviceInfo } from './perf/liteMode.js';

export { ExerciseShell } from './learning/ExerciseShell.js';
export type { DockTone, ExerciseShellProps } from './learning/ExerciseShell.js';
export { RiverProgress, RIVER_RUN_THRESHOLD } from './learning/RiverProgress.js';
export type { RiverProgressProps } from './learning/RiverProgress.js';
export { HeartRow } from './learning/HeartRow.js';
export type { HeartRowProps } from './learning/HeartRow.js';
export { GoalRing, GOAL_RING_SIZES } from './learning/GoalRing.js';
export type { GoalRingProps, GoalRingSize } from './learning/GoalRing.js';
export { SkillRadar } from './learning/SkillRadar.js';
export type { SkillRadarProps, SkillRadarAxis } from './learning/SkillRadar.js';
export {
  AchievementBadge,
  BADGE_SIZES,
  BADGE_CATEGORIES,
  BADGE_TIERS,
} from './learning/AchievementBadge.js';
export type {
  AchievementBadgeProps,
  BadgeArt,
  BadgeSize,
  BadgeCategory,
  BadgeTier,
} from './learning/AchievementBadge.js';
export { RankInsignia, RANK_INSIGNIA_SIZES, RANK_PIPS_OF } from './learning/RankInsignia.js';
export type {
  RankInsigniaProps,
  RankInsigniaSize,
  HilshaRank,
  RankPips,
} from './learning/RankInsignia.js';
export { OptionChip } from './learning/OptionChip.js';
export type { OptionChipProps, OptionChipState } from './learning/OptionChip.js';
export { WordTile, TileTray } from './learning/WordTile.js';
export type { WordTileProps, WordTileData, TileTrayProps } from './learning/WordTile.js';
export { BlankInput } from './learning/BlankInput.js';
export type { BlankInputProps, BlankAnswer, BlankChip } from './learning/BlankInput.js';
export { MatchGrid } from './learning/MatchGrid.js';
export type { MatchGridProps, MatchItem, MatchVerdict } from './learning/MatchGrid.js';
export { AudioButton } from './learning/AudioButton.js';
export type { AudioButtonProps, AudioPhase } from './learning/AudioButton.js';
export { SpanPicker, sentenceTokens, applySpanTap } from './learning/SpanPicker.js';
export type {
  SpanPickerProps,
  SpanPickerValue,
  SentenceToken,
  SpanRange,
  TokenRange,
} from './learning/SpanPicker.js';
export { PathNode, PATH_NODE_SIZE, PATH_NODE_CURRENT_SIZE } from './learning/PathNode.js';
export type { PathNodeProps, PathNodeStatus } from './learning/PathNode.js';
