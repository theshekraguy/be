import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { elevation, layout, radius, type ElevationToken } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';

export interface CardProps {
  readonly children: ReactNode;
  readonly level?: Extract<ElevationToken, 'flat' | 'raised' | 'overlay'>;
  readonly testID?: string;
}

/**
 * `04 §6.3`: elevation is material, not a shadow stack — and in dark theme it is
 * expressed by SURFACE LIGHTNESS rather than by shadow. So a dark card takes
 * `bg/surface-raised` and no offsets, which is why the shadow cannot simply be a
 * style constant shared by both themes.
 *
 * `material` (blur) is excluded from this component on purpose: it needs `expo-blur`
 * and a `lite`-mode fallback, so it belongs to the nav surfaces that use it.
 */
export function Card({ children, level = 'raised', testID }: CardProps): ReactNode {
  const theme = useTheme();
  const spec = elevation[level][theme.name];
  const shadows = spec.shadows;

  const style: ViewStyle = {
    backgroundColor:
      theme.name === 'dark' && level !== 'flat'
        ? theme.colors['bg/surface-raised']
        : theme.colors['bg/surface'],
    borderRadius: radius.lg,
    padding: layout.cardPadding,
    ...(spec.hairline ? { borderWidth: 1, borderColor: theme.colors['border/hairline'] } : {}),
    // RN takes one shadow, so the heaviest of the stack is the one that renders;
    // `boxShadow` carries the full stack on web. Dark theme has none by design.
    ...(shadows.length > 0 && shadows[shadows.length - 1] !== undefined
      ? {
          boxShadow: shadows.map((s) => `${s.x}px ${s.y}px ${s.blur}px ${s.color}`).join(', '),
        }
      : {}),
  };

  return (
    <View style={style} {...(testID !== undefined ? { testID } : {})}>
      {children}
    </View>
  );
}
