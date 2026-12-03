import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { bn, en } from '@boro/i18n';
import { semantic } from '@boro/tokens';
import { LocaleProvider } from '../../i18n/LocaleProvider.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { ExplainSheet, type ExplainSheetExplanation } from '../ExplainSheet.js';

const sample: ExplainSheetExplanation = {
  id: '01932000-0000-7000-8000-0000000000e1',
  skillId: '01932000-0000-7000-8000-0000000000e0',
  tier: 1,
  rule: { bn: 'a/an দিয়ে একটা বোঝায়।', en: 'a/an means one.' },
  examples: [
    { en: 'I have a fish.', bn: 'আমার একটা মাছ আছে।' },
    { en: 'She has an idea.', bn: 'তার একটা আইডিয়া আছে।' },
  ],
  bdErrorWarning: {
    bn: 'বাংলায় a/an বাদ পড়ে।',
    en: 'Bangla drops a/an.',
  },
};

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe('ExplainSheet', () => {
  it('shows the Bangla rule, both example lines, the warning, and closes on Got it', () => {
    const onClose = vi.fn();
    renderWithTheme(
      <LocaleProvider locale="bn">
        <ExplainSheet visible onClose={onClose} locale="bn" status="ready" explanation={sample} />
      </LocaleProvider>,
    );

    expect(screen.getByText(bn['lesson.explain'])).toBeTruthy();
    // Mixed Latin/Bangla is split across font runs (`Text`); match the styled node.
    const mixed =
      (text: string) =>
      (_content: string, el: Element | null): boolean =>
        el !== null && el.textContent === text && (el as HTMLElement).style.fontSize !== '';
    expect(screen.getByText(mixed(sample.rule.bn))).toBeTruthy();
    expect(screen.getByText(sample.examples[0]!.en)).toBeTruthy();
    expect(screen.getByText(sample.examples[0]!.bn)).toBeTruthy();
    expect(screen.getByText(mixed(sample.bdErrorWarning!.bn))).toBeTruthy();
    expect(screen.queryByText(bn['lesson.explainSimpler'])).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: bn['lesson.explainGotIt'] }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the English rule and the tier-2 tag when asked', () => {
    renderWithTheme(
      <LocaleProvider locale="en">
        <ExplainSheet
          visible
          onClose={() => undefined}
          locale="en"
          status="ready"
          explanation={{ ...sample, tier: 2 }}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText(en['lesson.explain'])).toBeTruthy();
    expect(screen.getByText(sample.rule.en)).toBeTruthy();
    expect(screen.getByText(en['lesson.explainSimpler'])).toBeTruthy();
    // Examples still teach English with Bangla under it.
    expect(screen.getByText(sample.examples[1]!.en)).toBeTruthy();
    expect(screen.getByText(sample.examples[1]!.bn)).toBeTruthy();
  });

  it('paints the BD warning with danger tokens', () => {
    renderWithTheme(
      <ExplainSheet
        visible
        onClose={() => undefined}
        locale="bn"
        status="ready"
        explanation={sample}
      />,
    );
    const block = screen.getByTestId('explain-bd-warning');
    expect(block.style.backgroundColor).toBe(rgb(semantic.light['danger/tint']));
  });

  it('shows a skeleton while loading and a calm line on error', () => {
    const onClose = vi.fn();
    const loading = renderWithTheme(
      <ExplainSheet
        visible
        onClose={onClose}
        locale="bn"
        status="loading"
        explanation={null}
        testID="explain"
      />,
    );
    expect(screen.getByText(bn['lesson.explain'])).toBeTruthy();
    expect(screen.queryByText(sample.rule.bn)).toBeNull();
    loading.unmount();

    renderWithTheme(
      <ExplainSheet visible onClose={onClose} locale="bn" status="error" explanation={null} />,
    );
    expect(screen.getByText(bn['lesson.explainLoadError'])).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: bn['lesson.explainGotIt'] }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('puts the teacher beside the title when given one, and nothing when not', () => {
    const withTeacher = renderWithTheme(
      <LocaleProvider locale="bn">
        <ExplainSheet
          visible
          onClose={vi.fn()}
          locale="bn"
          status="ready"
          explanation={sample}
          teacher="boro-bhai.svg"
        />
      </LocaleProvider>,
    );
    expect(screen.getByTestId('explain-teacher').getAttribute('src')).toBe('boro-bhai.svg');
    withTeacher.unmount();

    renderWithTheme(
      <LocaleProvider locale="bn">
        <ExplainSheet visible onClose={vi.fn()} locale="bn" status="ready" explanation={sample} />
      </LocaleProvider>,
    );
    expect(screen.queryByTestId('explain-teacher')).toBeNull();
  });
});
