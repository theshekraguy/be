/**
 * Tailwind preset for `apps/admin`. The admin SPA is the only Tailwind consumer;
 * mobile uses the native exporter.
 */
import { palette, semantic } from '../colors.js';
import { radius, space } from '../space.js';
import { typography } from '../typography.js';
import { duration } from '../motion.js';

function spaceScale(): Record<string, string> {
  return Object.fromEntries(space.map((v) => [String(v), `${v}px`]));
}

function fontSizes(): Record<string, [string, { lineHeight: string; letterSpacing: string }]> {
  return Object.fromEntries(
    Object.entries(typography).map(([k, v]) => [
      k,
      [
        `${v.fontSize}px`,
        { lineHeight: `${v.lineHeight}px`, letterSpacing: `${v.letterSpacing}px` },
      ],
    ]),
  );
}

/** Semantic tokens become CSS custom properties so a theme swap needs no rebuild. */
export function semanticCssVars(theme: 'light' | 'dark'): Record<string, string> {
  return Object.fromEntries(
    Object.entries(semantic[theme]).map(([k, v]) => [`--boro-${k.replace('/', '-')}`, v]),
  );
}

export const tailwindPreset = {
  theme: {
    extend: {
      colors: {
        ...palette,
        brand: {
          fill: 'var(--boro-brand-fill)',
          text: 'var(--boro-brand-text)',
          tint: 'var(--boro-brand-tint)',
        },
        surface: {
          DEFAULT: 'var(--boro-bg-surface)',
          sunken: 'var(--boro-bg-surface-sunken)',
          raised: 'var(--boro-bg-surface-raised)',
        },
        page: 'var(--boro-bg-page)',
        ink: {
          DEFAULT: 'var(--boro-text-primary)',
          secondary: 'var(--boro-text-secondary)',
          tertiary: 'var(--boro-text-tertiary)',
        },
        hairline: 'var(--boro-border-hairline)',
      },
      spacing: spaceScale(),
      borderRadius: Object.fromEntries(Object.entries(radius).map(([k, v]) => [k, `${v}px`])),
      fontSize: fontSizes(),
      transitionDuration: Object.fromEntries(
        Object.entries(duration).map(([k, v]) => [k, `${v}ms`]),
      ),
      fontFamily: {
        sans: ['Inter', 'Hind Siliguri', 'system-ui', 'sans-serif'],
        display: ['Baloo 2', 'Baloo Da 2', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
} as const;
