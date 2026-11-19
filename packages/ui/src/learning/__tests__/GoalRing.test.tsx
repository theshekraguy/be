import { describe, expect, it } from 'vitest';
import { semantic, space } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { GOAL_RING_SIZES, GoalRing, goalRingFraction } from '../GoalRing.js';

const label = 'আজকের লক্ষ্য: ৮ / ২০ XP';

describe('goalRingFraction', () => {
  it('is empty for a non-finite, negative, or zero-target ring, and full at the target', () => {
    expect(goalRingFraction(0, 20)).toBe(0);
    expect(goalRingFraction(-4, 20)).toBe(0);
    expect(goalRingFraction(Number.NaN, 20)).toBe(0);
    expect(goalRingFraction(8, Number.NaN)).toBe(0);
    expect(goalRingFraction(8, 0)).toBe(0);
    expect(goalRingFraction(8, -5)).toBe(0);
    expect(goalRingFraction(8, 20)).toBe(0.4);
    expect(goalRingFraction(20, 20)).toBe(1);
    expect(goalRingFraction(30, 20)).toBe(1);
  });
});

describe('GoalRing', () => {
  it('names the goal and draws no digits of its own', () => {
    const { getByRole, queryByTestId } = renderWithTheme(
      <GoalRing value={0} target={20} size="md" accessibilityLabel={label} />,
    );
    const ring = getByRole('progressbar');
    expect(ring.getAttribute('aria-label')).toBe(label);
    expect(ring.getAttribute('aria-valuemin')).toBe('0');
    expect(ring.getAttribute('aria-valuemax')).toBe('100');
    expect(ring.getAttribute('aria-valuenow')).toBe('0');
    expect(ring.textContent).toBe('');
    expect(queryByTestId('goal-ring-arc')).toBeNull();
  });

  it('fills by the fraction and clamps at full once value reaches the target', () => {
    const partial = renderWithTheme(
      <GoalRing value={8} target={20} size="md" accessibilityLabel={label} />,
    );
    expect(partial.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');

    const over = renderWithTheme(
      <GoalRing value={30} target={20} size="md" accessibilityLabel={label} />,
    );
    expect(over.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(over.getByTestId('goal-ring-arc').getAttribute('stroke-dashoffset')).toBe('0');
  });

  it('takes its diameter from the space scale and its colours from semantic tokens', () => {
    const { getByRole, container } = renderWithTheme(
      <GoalRing value={8} target={20} size="sm" accessibilityLabel={label} />,
    );
    const ring = getByRole('progressbar');
    expect(ring.style.width).toBe(`${GOAL_RING_SIZES.sm}px`);
    expect(GOAL_RING_SIZES.sm).toBe(space[11]);

    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe(String(GOAL_RING_SIZES.sm));

    const [track, arc] = container.querySelectorAll('circle');
    expect(track?.getAttribute('stroke')).toBe(semantic.light['bg/surface-sunken']);
    expect(arc?.getAttribute('stroke')).toBe(semantic.light['reward/fill']);
    // Gold is a stroke. Nothing is typed on it, so the dark-text rule has no
    // glyph to break — `text/on-brand` (light) never appears here.
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });

  it('uses the dark-theme gold, still with no text on it', () => {
    const { container } = renderWithTheme(
      <GoalRing value={8} target={20} size="lg" accessibilityLabel={label} />,
      { appearance: 'dark' },
    );
    const circles = container.querySelectorAll('circle');
    expect(circles[1]?.getAttribute('stroke')).toBe(semantic.dark['reward/fill']);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });
});
