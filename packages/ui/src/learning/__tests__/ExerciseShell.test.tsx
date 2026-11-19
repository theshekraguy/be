import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn, translate } from '@boro/i18n';
import { LocaleProvider } from '../../i18n/LocaleProvider.js';
import { Text } from '../../primitives/Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { ExerciseShell } from '../ExerciseShell.js';
import { HeartRow } from '../HeartRow.js';

const prompt = { bn: 'সঠিক শব্দটা বেছে নাও', en: 'Choose the right word' };

function shell(
  props: Partial<{
    progress: number;
    hearts: number | 'unlimited' | null;
    ctaLabel: string;
    ctaDisabled: boolean;
  }> = {},
) {
  return (
    <ExerciseShell
      prompt={prompt}
      progress={props.progress ?? 0}
      hearts={props.hearts === undefined ? null : props.hearts}
      onCheck={() => undefined}
      {...(props.ctaLabel !== undefined ? { ctaLabel: props.ctaLabel } : {})}
      {...(props.ctaDisabled !== undefined ? { ctaDisabled: props.ctaDisabled } : {})}
    >
      <Text token="body-m">cat</Text>
    </ExerciseShell>
  );
}

describe('HeartRow', () => {
  it('renders nothing when hearts are disabled', () => {
    const { queryByTestId, queryByText } = renderWithTheme(
      <HeartRow hearts={null} testID="heart-row" />,
    );
    expect(queryByTestId('heart-row')).toBeNull();
    expect(queryByText(bn['hearts.empty'])).toBeNull();
  });

  it('names the remaining hearts, and draws one icon per heart', () => {
    const { getByLabelText, container } = renderWithTheme(<HeartRow hearts={3} />);
    expect(getByLabelText(translate('a11y.heartsRemaining', { count: 3 }))).toBeTruthy();
    expect(container.querySelectorAll('svg')).toHaveLength(3);
  });

  it('truncates a fractional count and treats a negative or non-finite count as empty', () => {
    const fraction = renderWithTheme(<HeartRow hearts={3.9} />);
    expect(fraction.container.querySelectorAll('svg')).toHaveLength(3);

    for (const hearts of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const { getByText } = renderWithTheme(<HeartRow hearts={hearts} />);
      expect(getByText(bn['hearts.empty'])).toBeTruthy();
    }
  });

  it('says unlimited without inventing a count, and zero is still a row', () => {
    expect(
      renderWithTheme(<HeartRow hearts="unlimited" />).getByText(bn['hearts.unlimited']),
    ).toBeTruthy();
    expect(renderWithTheme(<HeartRow hearts={0} />).getByText(bn['hearts.empty'])).toBeTruthy();
  });

  it('uses Bangla digits when the locale asks for them', () => {
    const { getByLabelText } = renderWithTheme(
      <LocaleProvider locale="bn" banglaNumerals>
        <HeartRow hearts={3} />
      </LocaleProvider>,
    );
    expect(
      getByLabelText(translate('a11y.heartsRemaining', { count: 3 }, { banglaNumerals: true })),
    ).toBeTruthy();
  });
});

describe('ExerciseShell', () => {
  it('shows the Bangla prompt, a scaleX bar, and the slab, and reports the check tap', () => {
    const onCheck = vi.fn();
    const { getByTestId, getByRole, container } = renderWithTheme(
      <ExerciseShell prompt={prompt} progress={0.4} hearts={3} onCheck={onCheck}>
        <Text token="body-m">cat</Text>
      </ExerciseShell>,
    );
    expect(getByTestId('exercise-prompt').textContent).toBe(prompt.bn);
    const bar = getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    expect(bar.getAttribute('aria-label')).toBe(bn['lesson.progress']);
    expect((getByTestId('exercise-progress-fill') as HTMLElement).style.width).toBe('100%');
    fireEvent.click(getByRole('button', { name: bn['lesson.check'] }));
    expect(onCheck).toHaveBeenCalledTimes(1);
    const lip = [...container.querySelectorAll('*')].find(
      (el) => (el as HTMLElement).style.paddingBottom === '4px',
    );
    expect(lip, 'the footer CTA is the slab').toBeDefined();
  });

  it('hides the heart row only when hearts are null', () => {
    const off = renderWithTheme(shell({ hearts: null }));
    expect(off.queryByTestId('heart-row')).toBeNull();

    const none = renderWithTheme(shell({ hearts: 0 }));
    expect(none.getByTestId('heart-row')).toBeTruthy();
    expect(none.getByText(bn['hearts.empty'])).toBeTruthy();

    const unlimited = renderWithTheme(
      <LocaleProvider locale="en">{shell({ hearts: 'unlimited' })}</LocaleProvider>,
    );
    expect(unlimited.getByText('Unlimited hearts')).toBeTruthy();
  });

  it('follows the locale and an overridden CTA label', () => {
    const onCheck = vi.fn();
    const { getByTestId, getByRole } = renderWithTheme(
      <LocaleProvider locale="en">
        <ExerciseShell
          prompt={prompt}
          progress={1}
          hearts={2}
          onCheck={onCheck}
          ctaLabel="Continue"
        >
          <Text token="body-m">x</Text>
        </ExerciseShell>
      </LocaleProvider>,
    );
    expect(getByTestId('exercise-prompt').textContent).toBe(prompt.en);
    fireEvent.click(getByRole('button', { name: 'Continue' }));
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it('clamps progress, including under reduced motion', () => {
    const high = renderWithTheme(shell({ progress: 2 }));
    expect(high.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');

    const low = renderWithTheme(shell({ progress: -0.2 }));
    expect(low.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');

    const bad = renderWithTheme(shell({ progress: Number.NaN }), { reduceMotion: true });
    expect(bad.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });

  it('does not fire a disabled check, in either theme', () => {
    const onCheck = vi.fn();
    const { getByRole } = renderWithTheme(
      <ExerciseShell prompt={prompt} progress={0.5} hearts={1} onCheck={onCheck} ctaDisabled>
        <Text token="body-m">x</Text>
      </ExerciseShell>,
      { appearance: 'dark' },
    );
    fireEvent.click(getByRole('button', { name: bn['lesson.check'] }));
    expect(onCheck).not.toHaveBeenCalled();
  });
});
