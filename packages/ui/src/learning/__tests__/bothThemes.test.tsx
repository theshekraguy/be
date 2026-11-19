import { describe, expect, it } from 'vitest';
import { Text } from '../../primitives/Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { BothThemes } from '../bothThemes.js';

describe('BothThemes', () => {
  it('paints the same states once in each theme', () => {
    const { getByText, getAllByText } = renderWithTheme(
      <BothThemes render={() => <Text token="body-m">chip</Text>} />,
    );
    expect(getByText('light')).toBeTruthy();
    expect(getByText('dark')).toBeTruthy();
    expect(getAllByText('chip')).toHaveLength(2);
  });
});
