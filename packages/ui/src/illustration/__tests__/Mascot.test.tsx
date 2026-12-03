import { describe, expect, it } from 'vitest';
import { space } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { MASCOT_SIZES, Mascot } from '../Mascot.js';

describe('Mascot', () => {
  it('draws the art it is given, in a square box from the space scale', () => {
    const { getByTestId } = renderWithTheme(
      <Mascot art="chingri.svg" size="md" testID="chingri" />,
    );
    const img = getByTestId('chingri');
    expect(img.getAttribute('src')).toBe('chingri.svg');
    expect(img.getAttribute('width')).toBe(String(MASCOT_SIZES.md));
    expect(img.getAttribute('height')).toBe(String(MASCOT_SIZES.md));
    expect(MASCOT_SIZES).toEqual({ sm: space[11], md: space[12], lg: space[13] });
  });

  it('is decorative: hidden from the screen reader, with no text of its own', () => {
    const { getByTestId } = renderWithTheme(<Mascot art="ilu.svg" size="sm" testID="ilu" />);
    const img = getByTestId('ilu');
    expect(img.getAttribute('aria-hidden')).toBe('true');
    expect(img.getAttribute('alt')).toBe('');
  });

  it('keeps a caller style after its own size', () => {
    const { getByTestId } = renderWithTheme(
      <Mascot art="kakra.svg" size="lg" style={{ opacity: 0.5 }} testID="kakra" />,
    );
    const img = getByTestId('kakra');
    expect(img.style.opacity).toBe('0.5');
    expect(img.getAttribute('width')).toBe(String(MASCOT_SIZES.lg));
  });
});
