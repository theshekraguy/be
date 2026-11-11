import { describe, expect, it } from 'vitest';
import { Card } from '../Card.js';
import { Text } from '../../primitives/Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';

function surface(container: HTMLElement): HTMLElement {
  return container.firstElementChild as HTMLElement;
}

describe('Card', () => {
  it('expresses elevation as shadow in light theme', () => {
    const { container } = renderWithTheme(
      <Card>
        <Text token="body-m">x</Text>
      </Card>,
      { appearance: 'light' },
    );
    expect(surface(container).style.boxShadow).not.toBe('');
  });

  it('expresses elevation as surface lightness in dark theme (04 §6.3)', () => {
    // The rule that is easiest to get wrong: a dark card must NOT carry the light
    // theme's shadows, it must sit on a lighter surface.
    const { container } = renderWithTheme(
      <Card>
        <Text token="body-m">x</Text>
      </Card>,
      { appearance: 'dark' },
    );
    expect(surface(container).style.boxShadow).toBe('');
    expect(surface(container).style.backgroundColor).not.toBe('');
  });

  it('keeps the hairline at every level', () => {
    for (const level of ['flat', 'raised', 'overlay'] as const) {
      const { container } = renderWithTheme(
        <Card level={level}>
          <Text token="body-m">x</Text>
        </Card>,
      );
      expect(surface(container).style.borderWidth, level).not.toBe('');
    }
  });

  it('draws a flat card with no shadow in either theme', () => {
    for (const appearance of ['light', 'dark'] as const) {
      const { container } = renderWithTheme(
        <Card level="flat">
          <Text token="body-m">x</Text>
        </Card>,
        { appearance },
      );
      expect(surface(container).style.boxShadow, appearance).toBe('');
    }
  });
});
