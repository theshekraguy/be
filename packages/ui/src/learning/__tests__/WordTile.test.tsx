import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { TileTray, WordTile } from '../WordTile.js';

const TILES = [
  { id: 'a', text: 'I' },
  { id: 'b', text: 'like' },
  { id: 'c', text: 'fish' },
];

function labelsIn(root: HTMLElement): string[] {
  return [...root.querySelectorAll('[role="button"]')].map(
    (el) => el.getAttribute('aria-label') ?? '',
  );
}

describe('WordTile', () => {
  it('reports its id, marks a placed tile selected, and ignores a disabled one', () => {
    const onPress = vi.fn();
    const bank = renderWithTheme(<WordTile id="a" text="I" onPress={onPress} />);
    fireEvent.click(bank.getByRole('button', { name: 'I' }));
    expect(onPress).toHaveBeenCalledWith('a');

    const placed = renderWithTheme(<WordTile id="a" text="I" placed onPress={onPress} />);
    expect(placed.getByRole('button').getAttribute('aria-selected')).toBe('true');

    const locked = renderWithTheme(<WordTile id="a" text="I" disabled onPress={onPress} />);
    fireEvent.click(locked.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('TileTray', () => {
  it('appends bank taps and returns an answer tile, keeping the remaining order', () => {
    function Tray() {
      const [answer, setAnswer] = useState<readonly string[]>([]);
      return <TileTray tiles={TILES} answer={answer} onChange={setAnswer} />;
    }
    const { getByTestId, queryByTestId, getByText } = renderWithTheme(<Tray />);
    expect(getByText(bn['lesson.tapWordsInOrder'])).toBeTruthy();

    fireEvent.click(getByTestId('tile-bank-c'));
    fireEvent.click(getByTestId('tile-bank-a'));
    expect(labelsIn(getByTestId('tile-answer'))).toEqual(['fish', 'I']);
    expect(queryByTestId('tile-bank-c')).toBeNull();
    expect(queryByTestId('tile-bank-b')).not.toBeNull();

    fireEvent.click(getByTestId('tile-answer-c'));
    expect(labelsIn(getByTestId('tile-answer'))).toEqual(['I']);
    expect(queryByTestId('tile-bank-c')).not.toBeNull();
  });

  it('shows a prefilled answer and an unknown id, and does nothing while disabled', () => {
    const onChange = vi.fn();
    const filled = renderWithTheme(
      <TileTray tiles={TILES} answer={['b', 'missing']} onChange={onChange} />,
    );
    expect(labelsIn(filled.getByTestId('tile-answer'))).toEqual(['like', 'missing']);
    expect(filled.queryByTestId('tile-bank-b')).toBeNull();
    fireEvent.click(filled.getByTestId('tile-answer-missing'));
    expect(onChange).toHaveBeenCalledWith(['b']);

    onChange.mockClear();
    const locked = renderWithTheme(
      <TileTray tiles={TILES} answer={[]} onChange={onChange} disabled />,
    );
    fireEvent.click(locked.getByTestId('tile-bank-a'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
