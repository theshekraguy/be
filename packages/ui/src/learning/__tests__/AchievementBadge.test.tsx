import { describe, expect, it } from 'vitest';
import { semantic, space } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { ICONS } from '../../primitives/Icon.js';
import {
  BADGE_CATEGORIES,
  BADGE_SIZES,
  BADGE_TIERS,
  AchievementBadge,
  type BadgeCategory,
} from '../AchievementBadge.js';

const label = 'প্রথম ধরা';

const CATEGORY_PATH: Record<BadgeCategory, string> = {
  learning: ICONS.book,
  streak: ICONS.flame,
  social: ICONS.heart,
  forest: ICONS.leaf,
  exam: ICONS.star,
  exploration: ICONS.chevronRight,
};

function ring(container: HTMLElement): Element | null {
  return container.querySelector('circle');
}

describe('AchievementBadge', () => {
  it('names the badge and draws no text on the ring', () => {
    const { getByRole, container } = renderWithTheme(
      <AchievementBadge
        tier="gold"
        category="learning"
        locked={false}
        size="md"
        accessibilityLabel={label}
      />,
    );
    expect(getByRole('img').getAttribute('aria-label')).toBe(label);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });

  it('paints an unlocked ring in the tier colour, on a surface fill', () => {
    for (const tier of BADGE_TIERS) {
      const { container } = renderWithTheme(
        <AchievementBadge
          tier={tier}
          category="forest"
          locked={false}
          size="md"
          accessibilityLabel={label}
        />,
      );
      const circle = ring(container);
      expect(circle?.getAttribute('stroke'), tier).toBe(semantic.light[`badge/${tier}`]);
      expect(circle?.getAttribute('fill'), tier).toBe(semantic.light['bg/surface']);
      expect(container.querySelector('path')?.getAttribute('stroke')).toBe(
        semantic.light['text/primary'],
      );
    }
  });

  it('uses the dark-theme gold for an unlocked gold ring, still with no text on it', () => {
    const { container } = renderWithTheme(
      <AchievementBadge
        tier="gold"
        category="learning"
        locked={false}
        size="lg"
        accessibilityLabel={label}
      />,
      { appearance: 'dark' },
    );
    expect(ring(container)?.getAttribute('stroke')).toBe(semantic.dark['badge/gold']);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });

  it('locks with a sunken fill, a muted icon, and no tier colour', () => {
    for (const tier of BADGE_TIERS) {
      const { container } = renderWithTheme(
        <AchievementBadge
          tier={tier}
          category="streak"
          locked
          size="sm"
          accessibilityLabel={label}
        />,
      );
      const circle = ring(container);
      expect(circle?.getAttribute('fill'), tier).toBe(semantic.light['bg/surface-sunken']);
      expect(circle?.getAttribute('stroke'), tier).toBe(semantic.light['border/strong']);
      expect(circle?.getAttribute('stroke'), tier).not.toBe(semantic.light[`badge/${tier}`]);
      expect(container.querySelector('path')?.getAttribute('stroke')).toBe(
        semantic.light['text/tertiary'],
      );
    }
  });

  it('beads an earned badge in its tier colour and leaves a locked one plain', () => {
    const earned = renderWithTheme(
      <AchievementBadge
        tier="gold"
        category="forest"
        locked={false}
        size="md"
        accessibilityLabel={label}
      />,
    );
    const beads = earned.container.querySelector('[data-testid="badge-beads"]');
    expect(beads?.getAttribute('stroke')).toBe(semantic.light['badge/gold']);
    const locked = renderWithTheme(
      <AchievementBadge
        tier="gold"
        category="forest"
        locked
        size="md"
        accessibilityLabel={label}
      />,
    );
    expect(locked.container.querySelector('[data-testid="badge-beads"]')).toBeNull();
  });

  it('picks the category icon and takes its diameter from the space scale', () => {
    for (const category of BADGE_CATEGORIES) {
      const { container } = renderWithTheme(
        <AchievementBadge
          tier="silver"
          category={category}
          locked={false}
          size="sm"
          accessibilityLabel={label}
        />,
      );
      expect(container.querySelector('path')?.getAttribute('d'), category).toBe(
        CATEGORY_PATH[category],
      );
    }

    const { getByRole } = renderWithTheme(
      <AchievementBadge
        tier="bronze"
        category="learning"
        locked={false}
        size="sm"
        accessibilityLabel={label}
      />,
    );
    expect(getByRole('img').style.width).toBe(`${BADGE_SIZES.sm}px`);
    expect(BADGE_SIZES.sm).toBe(space[11]);
    expect(BADGE_SIZES.md).toBe(space[12]);
    expect(BADGE_SIZES.lg).toBe(space[13]);
  });

  describe('with rickshaw art', () => {
    const art = { frame: 'frame-gold.svg', emblem: 'emblem-first-catch.svg' };

    it('draws the frame with the emblem in it, and no generic ring or category icon', () => {
      const { getByTestId, container } = renderWithTheme(
        <AchievementBadge
          tier="gold"
          category="learning"
          locked={false}
          size="md"
          accessibilityLabel={label}
          art={art}
        />,
      );
      expect(getByTestId('badge-frame').getAttribute('src')).toBe(art.frame);
      expect(getByTestId('badge-frame').getAttribute('width')).toBe(String(BADGE_SIZES.md));
      const emblem = getByTestId('badge-emblem');
      expect(emblem.getAttribute('src')).toBe(art.emblem);
      expect(emblem.getAttribute('width')).toBe(String(BADGE_SIZES.md / 2));
      expect(emblem.getAttribute('data-tint')).toBeNull();
      expect(container.querySelector('circle')).toBeNull();
      expect(container.querySelector('path')).toBeNull();
    });

    it('locked, shows the emblem as a muted silhouette in the sunken disc, with no frame', () => {
      const { getByTestId, queryByTestId, container } = renderWithTheme(
        <AchievementBadge
          tier="gold"
          category="learning"
          locked
          size="md"
          accessibilityLabel={label}
          art={art}
        />,
      );
      expect(queryByTestId('badge-frame')).toBeNull();
      expect(getByTestId('badge-emblem').getAttribute('data-tint')).toBe(
        semantic.light['text/tertiary'],
      );
      expect(ring(container)?.getAttribute('stroke')).toBe(semantic.light['border/strong']);
      expect(ring(container)?.getAttribute('fill')).toBe(semantic.light['bg/surface-sunken']);
      expect(container.querySelectorAll('circle')).toHaveLength(1);
    });
  });
});
