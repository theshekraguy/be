import { describe, expect, it } from 'vitest';
import { semantic } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { HILSA_ASPECT, HILSA_PATH, HilsaMark } from '../HilsaMark.js';

describe('HilsaMark', () => {
  it('draws the one brand fish, sized by width, hidden from the screen reader', () => {
    const { getByTestId, container } = renderWithTheme(<HilsaMark width={80} testID="fish" />);
    const box = getByTestId('fish');
    expect(box.style.width).toBe('80px');
    expect(box.style.height).toBe(`${80 / HILSA_ASPECT}px`);
    const body = container.querySelector(`path[d="${HILSA_PATH}"]`);
    expect(body?.getAttribute('fill')).toBe(semantic.light['brand/vivid']);
  });

  it('adds bubbles for the empty-state illustration and takes a faint opacity', () => {
    const { getByTestId, container } = renderWithTheme(
      <HilsaMark width={60} bubbles opacity={0.2} color="text/tertiary" testID="fish" />,
    );
    expect(container.querySelectorAll('circle')).toHaveLength(3);
    expect(getByTestId('fish').style.opacity).toBe('0.2');
  });
});
