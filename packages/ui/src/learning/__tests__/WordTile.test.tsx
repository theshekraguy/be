import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { flightOffset, TileTray, WordTile } from '../WordTile.js';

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

  it('leaves an empty slot where a used word was, so the bank does not reflow', () => {
    function Tray() {
      const [answer, setAnswer] = useState<readonly string[]>([]);
      return <TileTray tiles={TILES} answer={answer} onChange={setAnswer} />;
    }
    const { getByTestId, queryByTestId } = renderWithTheme(<Tray />);
    fireEvent.click(getByTestId('tile-bank-b'));
    expect(queryByTestId('tile-bank-b')).toBeNull();
    expect(queryByTestId('tile-slot-b')).not.toBeNull();
    // The word stays mounted, unseen, so it can fly back; it is hidden from a
    // screen reader and tapping it does nothing.
    const ghost = getByTestId('tile-slot-b').querySelector('[role="button"]') as HTMLElement;
    expect(ghost.closest('[aria-hidden="true"]')).not.toBeNull();
    fireEvent.click(ghost);
    expect(labelsIn(getByTestId('tile-answer'))).toEqual(['like']);
  });

  it('moves words at once with reduced motion and in lite', () => {
    for (const opts of [{ reduceMotion: true }, { lite: true }]) {
      function Tray() {
        const [answer, setAnswer] = useState<readonly string[]>([]);
        return <TileTray tiles={TILES} answer={answer} onChange={setAnswer} />;
      }
      const { getByTestId } = renderWithTheme(<Tray />, opts);
      fireEvent.click(getByTestId('tile-bank-a'));
      expect(labelsIn(getByTestId('tile-answer'))).toEqual(['I']);
      fireEvent.click(getByTestId('tile-answer-a'));
      expect(labelsIn(getByTestId('tile-answer'))).toEqual([]);
      expect(getByTestId('tile-bank-a')).toBeTruthy();
    }
  });
});

describe('TileTray answer line', () => {
  it('lays out every word in an unseen sizer, so the line is tall enough from the start', () => {
    const { getByTestId } = renderWithTheme(
      <TileTray tiles={TILES} answer={[]} onChange={() => undefined} />,
    );
    const sizer = getByTestId('tile-answer-sizer');
    expect(sizer.textContent).toBe('Ilikefish');
    expect(sizer.getAttribute('aria-hidden')).toBe('true');
    expect(sizer.querySelector('[role="button"]')).toBeNull();
  });
});

describe('flightOffset', () => {
  it('is the translation that puts a tile drawn at the destination back at the source', () => {
    expect(flightOffset({ x: 10, y: 120 }, { x: 40, y: 20 })).toEqual({ x: -30, y: 100 });
    expect(flightOffset({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({ x: 0, y: 0 });
  });
});
