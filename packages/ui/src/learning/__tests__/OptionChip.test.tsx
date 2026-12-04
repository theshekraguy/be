import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { moment, semantic } from '@boro/tokens';
import { ICONS } from '../../primitives/Icon.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { OptionChip, type OptionChipState } from '../OptionChip.js';

function named(label: string, state: OptionChipState): string {
  if (state === 'selected') return `${label}, ${bn['lesson.selected']}`;
  if (state === 'correct') return `${label}, ${bn['lesson.correct']}`;
  if (state === 'wrong') return `${label}, ${bn['lesson.wrong']}`;
  return label;
}

describe('OptionChip', () => {
  it('announces selected, correct and wrong through accessibility state, not colour alone', () => {
    const selected = renderWithTheme(<OptionChip id="a" label="cat" state="selected" />);
    const chosen = selected.getByRole('radio');
    expect(chosen.getAttribute('aria-selected')).toBe('true');
    expect(chosen.getAttribute('aria-label')).toBe(named('cat', 'selected'));
    expect(selected.container.querySelector('path')).toBeNull();

    const correct = renderWithTheme(<OptionChip id="a" label="cat" state="correct" />);
    const right = correct.getByRole('radio');
    expect(right.getAttribute('aria-checked')).toBe('true');
    expect(right.getAttribute('aria-disabled')).toBe('true');
    expect(right.getAttribute('aria-label')).toBe(named('cat', 'correct'));
    expect(correct.container.querySelector('path')?.getAttribute('d')).toBe(ICONS.check);

    const wrong = renderWithTheme(<OptionChip id="a" label="cat" state="wrong" />);
    const miss = wrong.getByRole('radio');
    expect(miss.getAttribute('aria-checked')).toBe('false');
    expect(miss.getAttribute('aria-label')).toBe(named('cat', 'wrong'));
    expect(wrong.container.querySelector('path')?.getAttribute('d')).toBe(ICONS.close);

    const off = renderWithTheme(<OptionChip id="a" label="cat" state="disabled" />);
    expect(off.getByRole('radio').getAttribute('aria-disabled')).toBe('true');
    expect(off.getByRole('radio').getAttribute('aria-label')).toBe('cat');
  });

  it('reports the id when pressed, and nothing when disabled, correct, wrong, or locked', () => {
    const onPress = vi.fn();
    const live = renderWithTheme(<OptionChip id="cat" label="cat" onPress={onPress} />);
    fireEvent.click(live.getByRole('radio'));
    expect(onPress).toHaveBeenCalledWith('cat');

    for (const state of ['disabled', 'correct', 'wrong'] as const) {
      const { getByRole } = renderWithTheme(
        <OptionChip id="cat" label="cat" state={state} onPress={onPress} />,
      );
      fireEvent.click(getByRole('radio'));
    }
    const locked = renderWithTheme(
      <OptionChip id="cat" label="cat" state="selected" disabled onPress={onPress} />,
    );
    fireEvent.click(locked.getByRole('radio'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('leaves the right/wrong cue to the screen (P113), and still shows the icon without motion', () => {
    const play = vi.fn();
    const mounted = renderWithTheme(<OptionChip id="cat" label="cat" state="correct" />, { play });
    expect(play).not.toHaveBeenCalled();
    expect(mounted.container.querySelector('path')).not.toBeNull();

    /** The learner's pick, checked: `selected` → `to`. */
    function Grade({ to }: { readonly to: OptionChipState }): ReactNode {
      const [state, setState] = useState<OptionChipState>('selected');
      return <OptionChip id="cat" label="cat" state={state} onPress={() => setState(to)} />;
    }

    const correct = renderWithTheme(<Grade to="correct" />, { play });
    fireEvent.click(correct.getByRole('radio'));
    expect(play).toHaveBeenCalledWith('buttonPress');
    expect(play).not.toHaveBeenCalledWith('correct');
    expect(correct.getByRole('radio').getAttribute('aria-checked')).toBe('true');

    play.mockClear();
    const wrong = renderWithTheme(<Grade to="wrong" />, { play, reduceMotion: true });
    fireEvent.click(wrong.getByRole('radio'));
    expect(play).not.toHaveBeenCalledWith('wrong');
    expect(wrong.container.querySelector('path')?.getAttribute('d')).toBe(ICONS.close);

    play.mockClear();
    const selected = renderWithTheme(<Grade to="selected" />, { play });
    fireEvent.click(selected.getByRole('radio'));
    expect(play).toHaveBeenCalledWith('buttonPress');
    expect(play).not.toHaveBeenCalledWith('correct');
    expect(play).not.toHaveBeenCalledWith('wrong');
  });

  it('bursts gold off a correct answer only, from behind the check (04 §5.3)', () => {
    const correct = renderWithTheme(<OptionChip id="a" label="Hilsa" state="correct" testID="c" />);
    const burst = correct.getByTestId('c-burst');
    expect(burst.children).toHaveLength(moment.burstParticles);
    for (const dot of Array.from(burst.children)) {
      expect((dot as HTMLElement).style.backgroundColor).toBe(rgb(semantic.light['reward/fill']));
    }
    const wrong = renderWithTheme(<OptionChip id="b" label="Prawn" state="wrong" testID="w" />);
    expect(wrong.queryByTestId('w-burst')).toBeNull();
    const chosen = renderWithTheme(<OptionChip id="d" label="Carp" state="selected" testID="s" />);
    expect(chosen.queryByTestId('s-burst')).toBeNull();
  });

  it('stays silent when a wrong pick reveals the right option (default → correct)', () => {
    const play = vi.fn();
    /** Another option, not the pick: the check marks it `correct` to show the answer. */
    function Reveal(): ReactNode {
      const [state, setState] = useState<OptionChipState>('default');
      return (
        <>
          <OptionChip id="cat" label="cat" state={state} />
          <button type="button" onClick={() => setState('correct')}>
            check
          </button>
        </>
      );
    }
    const revealed = renderWithTheme(<Reveal />, { play });
    fireEvent.click(revealed.getByText('check'));
    expect(revealed.getByRole('radio').getAttribute('aria-checked')).toBe('true');
    expect(play).not.toHaveBeenCalled();
  });
});

function rgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
