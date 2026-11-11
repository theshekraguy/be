import { describe, expect, it } from 'vitest';
import { fontFamily, fontFace, typography } from '@boro/tokens';
import { Text } from '../Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';

/** react-native-web emits inline styles, so the resolved values are readable. */
function styleOf(el: Element): CSSStyleDeclaration {
  return (el as HTMLElement).style;
}

describe('Text', () => {
  it('uses the Bangla line height whenever any Bangla is present', () => {
    // CLAUDE.md §8: Bangla must render with the bn line-height tokens. A mixed line
    // sized for Latin clips reph and conjuncts.
    const bn = renderWithTheme(<Text token="body-l">আমি শিখছি</Text>);
    const mixed = renderWithTheme(<Text token="body-l">Lesson 3 — শব্দ</Text>);
    const en = renderWithTheme(<Text token="body-l">Lesson 3</Text>);

    const bnLh = styleOf(bn.getByText('আমি শিখছি')).lineHeight;
    const mixedLh = styleOf(mixed.container.querySelector('[dir]') ?? mixed.container).lineHeight;
    const enLh = styleOf(en.getByText('Lesson 3')).lineHeight;

    expect(bnLh).toBe(`${typography['body-l'].lineHeightBn}px`);
    expect(mixedLh).toBe(`${typography['body-l'].lineHeightBn}px`);
    expect(enLh).toBe(`${typography['body-l'].lineHeight}px`);
  });

  it('emits a registered face, never a bare family', () => {
    const { getByText } = renderWithTheme(<Text token="title-m">Progress</Text>);
    expect(styleOf(getByText('Progress')).fontFamily).toContain(
      fontFace(fontFamily.uiLatin, typography['title-m'].fontWeight),
    );
  });

  it('segments a mixed run so Bangla does not fall to an OS font (04 §4.1)', () => {
    const { container } = renderWithTheme(<Text token="body-m">তোমার streak আজ</Text>);
    const families = [...container.querySelectorAll('*')]
      .map((el) => styleOf(el).fontFamily)
      .filter((f) => f !== '');
    expect(families.some((f) => f.includes(fontFamily.uiBangla))).toBe(true);
    expect(families.some((f) => f.includes(fontFamily.uiLatin))).toBe(true);
  });

  it('does not segment single-script text, so the common case is one node', () => {
    const { getByText } = renderWithTheme(<Text token="body-m">আমি শিখছি</Text>);
    expect(getByText('আমি শিখছি').querySelectorAll('*')).toHaveLength(0);
  });

  it('applies the font scale from the provider', () => {
    const { getByText } = renderWithTheme(<Text token="body-m">Scaled</Text>, { fontScale: 2 });
    expect(styleOf(getByText('Scaled')).fontSize).toBe(`${typography['body-m'].fontSize * 2}px`);
  });

  it('clamps the font scale at 200% so a title cannot clip (04 §4.2)', () => {
    const { getByText } = renderWithTheme(<Text token="title-l">Big</Text>, { fontScale: 4 });
    expect(styleOf(getByText('Big')).fontSize).toBe(`${typography['title-l'].fontSize * 2}px`);
  });

  it('resolves its colour from the theme, differently per theme', () => {
    // Queried through each result's own container: `getByText` searches the whole
    // document, and both renders are mounted at once here.
    const light = renderWithTheme(<Text token="body-m">Hi</Text>, { appearance: 'light' });
    const dark = renderWithTheme(<Text token="body-m">Hi</Text>, { appearance: 'dark' });
    const colour = (r: { container: HTMLElement }): string =>
      styleOf(r.container.firstElementChild as Element).color;
    expect(colour(light)).not.toBe(colour(dark));
  });

  it('marks changing numbers tabular so digits do not jitter (04 §4.2)', () => {
    const { getByText } = renderWithTheme(<Text token="num-hero">120</Text>);
    expect(styleOf(getByText('120')).fontVariant).toBe('tabular-nums');
  });
});
