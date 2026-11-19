import { describe, expect, it } from 'vitest';
import { duration, easing, haptics, moment, spring } from '../motion.js';
import { elevation, radius, space, layout, breakpoints } from '../space.js';
import { semanticCssVars, tailwindPreset } from '../exporters/tailwind.js';

describe('spring presets', () => {
  it('are all physically sane', () => {
    for (const [name, s] of Object.entries(spring)) {
      expect(s.damping, name).toBeGreaterThan(0);
      expect(s.stiffness, name).toBeGreaterThan(0);
      expect(s.mass, name).toBeGreaterThan(0);
    }
  });

  it('orders snappiness the way 04 §5.2 describes', () => {
    // `track` is critically damped for gesture following; `pop` is the loosest
    // because it is the only preset that is supposed to overshoot.
    expect(spring.pop.damping).toBeLessThan(spring.snap.damping);
    expect(spring.track.damping).toBeGreaterThan(spring.flow.damping);
    expect(spring.flow.stiffness).toBeLessThan(spring.snap.stiffness);
  });

  it('clamps overshoot only where overshoot would be wrong', () => {
    // A gesture-tracked value must not bounce past the finger.
    expect(spring.track.overshootClamping).toBe(true);
    expect(spring.snap.overshootClamping).toBe(false);
  });
});

describe('durations', () => {
  it('increase monotonically from instant to slow', () => {
    expect(duration.instant).toBeLessThan(duration.fast);
    expect(duration.fast).toBeLessThan(duration.base);
    expect(duration.base).toBeLessThan(duration.slow);
    expect(duration.slow).toBeLessThan(duration.ambient);
  });

  it('leaves a toast up long enough to read, past the animation scale', () => {
    expect(duration.toastDismiss).toBeGreaterThan(duration.slow);
    expect(duration.toastDismiss).toBeGreaterThan(duration.ambient);
  });

  it('keeps every celebration inside the skippable budget', () => {
    // `04 §5.3`: celebrations are <= 1.2 s and tap-to-skip.
    expect(moment.maxCelebrationMs).toBeLessThanOrEqual(1200);
    expect(moment.xpCountUpMs).toBeLessThan(moment.maxCelebrationMs);
  });

  it('gives tree growth the longest signature timing', () => {
    // It is the daily payoff for a 45-day commitment (`04 §5.3`).
    const signature = [moment.xpCountUpMs, moment.streakGlowOutMs, moment.rankTransformMs];
    for (const t of signature) expect(moment.treeGrowthMs).toBeGreaterThan(t);
  });

  it('settles a wrong answer rather than shaking it', () => {
    // A shake reads as scolding (`04 §5.3`); a single small settle does not.
    expect(moment.wrongSettlePx).toBeLessThanOrEqual(8);
    expect(moment.wrongSettlePx).toBeGreaterThan(0);
  });
});

describe('easing curves', () => {
  it('are all valid cubic-bezier declarations', () => {
    for (const [name, value] of Object.entries(easing)) {
      expect(value, name).toMatch(
        /^cubic-bezier\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)$/,
      );
    }
  });
});

describe('haptics map', () => {
  it('names both platforms for every event (04 §5.4)', () => {
    for (const [event, h] of Object.entries(haptics)) {
      expect(h.ios, event).toBeTruthy();
      expect(h.android, event).toBeTruthy();
    }
  });
});

describe('space and layout', () => {
  it('is an ascending 8 pt grid with 4 pt half-steps', () => {
    for (let i = 1; i < space.length; i++) {
      expect(space[i]!).toBeGreaterThan(space[i - 1]!);
    }
    // Above the 4 pt half-steps everything is a multiple of 4.
    for (const v of space.filter((s) => s >= 4)) expect(v % 4).toBe(0);
  });

  it('meets the 44 dp minimum touch target', () => {
    expect(layout.minTouchTarget).toBeGreaterThanOrEqual(44);
  });

  it('orders radii ascending with a pill at the end', () => {
    const ordered = [radius.xs, radius.sm, radius.md, radius.lg, radius.xl];
    for (let i = 1; i < ordered.length; i++) expect(ordered[i]!).toBeGreaterThan(ordered[i - 1]!);
    expect(radius.pill).toBeGreaterThan(radius.xl);
  });

  it('orders breakpoints ascending', () => {
    const vals = Object.values(breakpoints);
    for (let i = 1; i < vals.length; i++) expect(vals[i]!).toBeGreaterThan(vals[i - 1]!);
  });

  it('expresses dark elevation by surface, not by shadow (04 §6.3)', () => {
    expect(elevation.raised.dark.shadows).toHaveLength(0);
    expect(elevation.raised.light.shadows.length).toBeGreaterThan(0);
    expect(elevation.raised.dark.surface).toBe('bg/surface-raised');
  });

  it('gives every elevation level a lite-mode path where it blurs', () => {
    expect(elevation.material.light.liteFallbackOpacity).toBeGreaterThan(0.9);
    expect(elevation.material.dark.liteFallbackOpacity).toBeGreaterThan(0.9);
  });
});

describe('the tailwind preset', () => {
  it('emits a CSS custom property per semantic token, per theme', () => {
    for (const theme of ['light', 'dark'] as const) {
      const vars = semanticCssVars(theme);
      expect(Object.keys(vars).length).toBeGreaterThan(20);
      for (const [name, value] of Object.entries(vars)) {
        expect(name.startsWith('--boro-'), name).toBe(true);
        expect(name.includes('/'), name).toBe(false);
        expect(value.length, name).toBeGreaterThan(0);
      }
    }
  });

  it('wires semantic colours through the variables, not through literal hex', () => {
    const { colors } = tailwindPreset.theme.extend;
    expect(colors.brand.fill).toBe('var(--boro-brand-fill)');
    expect(colors.page).toBe('var(--boro-bg-page)');
  });

  it('declares Bangla faces in every text stack so Bangla cannot fall back to Latin', () => {
    const { fontFamily: ff } = tailwindPreset.theme.extend;
    expect(ff.sans).toContain('Hind Siliguri');
    expect(ff.display).toContain('Baloo Da 2');
  });

  it('exposes the space scale in px', () => {
    expect(tailwindPreset.theme.extend.spacing['16']).toBe('16px');
  });
});
