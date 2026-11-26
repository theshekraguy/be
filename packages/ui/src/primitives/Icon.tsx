import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { SemanticToken } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';

/**
 * The icon set. Paths are drawn on a 24-unit grid with a 2-unit stroke so they stay
 * legible at 16 px on the floor device, and they are original rather than lifted
 * from an icon library (I5 — no copied content, and most icon sets carry attribution
 * terms we would then have to honour in the app).
 *
 * This is the MVP subset. The inventory in `04 §6.5` is the full target.
 */
export const ICONS = {
  check: 'M4 12.5l5 5L20 6.5',
  close: 'M6 6l12 12M18 6L6 18',
  chevronRight: 'M9 5l7 7-7 7',
  chevronLeft: 'M15 5l-7 7 7 7',
  /** Right-pointing triangle; nudged ~1 unit right so it reads centred in the disc. */
  play: 'M9 7l9 5-9 5z',
  heart: 'M12 20s-7-4.6-7-9.6A4.4 4.4 0 0112 7a4.4 4.4 0 017 3.4c0 5-7 9.6-7 9.6z',
  flame: 'M12 3c3 4 5 6 5 9a5 5 0 01-10 0c0-1.6.8-2.7 2-4 .3 1.2 1 2 2 2 0-3 .5-5 1-7z',
  leaf: 'M20 4C10 4 4 9 4 16c0 2 1 4 1 4s2-7 10-9c-4 3-6 5-7 9 8 1 12-5 12-16z',
  speaker: 'M4 9h3l5-4v14l-5-4H4V9zM17 8a6 6 0 010 8',
  mic: 'M12 4a3 3 0 013 3v4a3 3 0 01-6 0V7a3 3 0 013-3zM6 11a6 6 0 0012 0M12 17v4',
  book: 'M4 5h7v15H4V5zm9 0h7v15h-7V5z',
  lock: 'M6 11h12v9H6v-9zm3 0V8a3 3 0 016 0v3',
  star: 'M12 4l2.4 5 5.6.8-4 4 1 5.6-5-2.8-5 2.8 1-5.6-4-4 5.6-.8z',
  /** Circle with an i — the "বুঝিয়ে দাও" affordance (`02 §5.3`). */
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8h.01',
  // Tab bar and status strip (`04 §6.6`, §6.8).
  home: 'M4 11l8-7 8 7M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  path: 'M6 19.5c3.5 0 3.5-5 6-5s2.5-5 6-5M4.5 19.5a1.5 1.5 0 103 0 1.5 1.5 0 10-3 0M16.5 9.5a1.5 1.5 0 103 0 1.5 1.5 0 10-3 0',
  review: 'M19.5 12a7.5 7.5 0 01-13.3 4.8M4.5 12a7.5 7.5 0 0113.3-4.8M18 3.5v4h-4M6 20.5v-4h4',
  tree: 'M12 21v-5.5M12 15.5c-3.9 0-6-2.2-6-5.2a6 6 0 0112 0c0 3-2.1 5.2-6 5.2zM9.5 12.5l2.5 2 2.5-2',
  profile: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c1.4-3.7 4.1-5.5 7.5-5.5s6.1 1.8 7.5 5.5',
  pearl: 'M12 19.5a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM9 10a3 3 0 013-2',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  chart: 'M5 20V11M12 20V5M19 20v-6',
  trophy:
    'M8 4h8v5a4 4 0 01-8 0V4zM12 13v4M8.5 20h7M8 6H5.5a2.5 2.5 0 002.7 3.4M16 6h2.5a2.5 2.5 0 01-2.7 3.4',
  shield: 'M12 3.5l7 2.8v5.5c0 4.3-2.9 7.3-7 8.7-4.1-1.4-7-4.4-7-8.7V6.3l7-2.8z',
  offline:
    'M4 4l16 16M8.8 15.7a4.5 4.5 0 016.4 0M5.4 12.3a9 9 0 014.3-2.2M18.6 12.3a9 9 0 00-2.4-1.6M12 19.5h.01',
} as const;

export type IconName = keyof typeof ICONS;

/** Sizes that exist, so an icon cannot be set to an arbitrary pixel value. */
export const ICON_SIZES = { xs: 16, sm: 20, md: 24, lg: 32 } as const;
export type IconSize = keyof typeof ICON_SIZES;

export interface IconProps {
  readonly name: IconName;
  readonly size?: IconSize;
  readonly color?: SemanticToken;
  /** Omitted means decorative: hidden from the screen reader, which is the default
   *  because an icon beside a label would otherwise be read twice. */
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

export function Icon({
  name,
  size = 'md',
  color = 'text/primary',
  accessibilityLabel,
  testID,
}: IconProps): ReactNode {
  const theme = useTheme();
  const px = ICON_SIZES[size];
  const decorative = accessibilityLabel === undefined;

  return (
    <Svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden={decorative}
      // Android's flag; on web it would reach the DOM as an unknown attribute.
      {...(Platform.OS === 'web'
        ? { 'aria-hidden': decorative }
        : { importantForAccessibility: decorative ? 'no-hide-descendants' : 'yes' })}
      {...(decorative ? {} : { accessibilityRole: 'image' as const, accessibilityLabel })}
      {...(testID !== undefined ? { testID } : {})}
    >
      <Path
        d={ICONS[name]}
        stroke={theme.colors[color]}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
