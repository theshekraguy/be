import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { Pressable } from '../../primitives/Pressable.js';
import { Text } from '../../primitives/Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { MatchGrid } from '../MatchGrid.js';

const LEFT = [
  { id: 'l1', text: 'cat' },
  { id: 'l2', text: 'fish' },
];
const RIGHT = [
  { id: 'r1', text: 'বিড়াল' },
  { id: 'r2', text: 'ইলিশ' },
];

describe('MatchGrid', () => {
  it('pairs left then right, and ignores a right tap with nothing armed', () => {
    const onChange = vi.fn();
    const { getByTestId } = renderWithTheme(
      <MatchGrid left={LEFT} right={RIGHT} pairs={{}} onChange={onChange} />,
    );
    fireEvent.click(getByTestId('match-right-r1'));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(getByTestId('match-left-l1'));
    expect(getByTestId('match-left-l1').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(getByTestId('match-left-l2'));
    expect(getByTestId('match-left-l1').getAttribute('aria-selected')).toBeNull();
    expect(getByTestId('match-left-l2').getAttribute('aria-selected')).toBe('true');

    fireEvent.click(getByTestId('match-left-l2'));
    expect(getByTestId('match-left-l2').getAttribute('aria-selected')).toBeNull();

    fireEvent.click(getByTestId('match-left-l1'));
    fireEvent.click(getByTestId('match-right-r1'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ l1: 'r1' });
  });

  it('locks a pair so neither side can be chosen again', () => {
    function Grid() {
      const [pairs, setPairs] = useState<Record<string, string>>({});
      return <MatchGrid left={LEFT} right={RIGHT} pairs={pairs} onChange={setPairs} />;
    }
    const { getByTestId } = renderWithTheme(<Grid />);
    fireEvent.click(getByTestId('match-left-l1'));
    fireEvent.click(getByTestId('match-right-r1'));
    const paired = `cat, ${bn['lesson.paired']}`;
    expect(getByTestId('match-left-l1').getAttribute('aria-label')).toBe(paired);
    expect(getByTestId('match-left-l1').getAttribute('aria-disabled')).toBe('true');
    expect(getByTestId('match-right-r1').getAttribute('aria-disabled')).toBe('true');

    fireEvent.click(getByTestId('match-left-l1'));
    fireEvent.click(getByTestId('match-left-l2'));
    fireEvent.click(getByTestId('match-right-r1'));
    expect(getByTestId('match-left-l2').getAttribute('aria-selected')).toBe('true');
    expect(getByTestId('match-right-r2').getAttribute('aria-selected')).toBeNull();
  });

  it('shows an armed left on first paint, and clears it when the row disappears or gets paired from outside', () => {
    const armed = renderWithTheme(
      <MatchGrid
        left={LEFT}
        right={RIGHT}
        pairs={{}}
        onChange={() => undefined}
        initialArmedLeftId="l2"
      />,
    );
    expect(armed.getByTestId('match-left-l2').getAttribute('aria-selected')).toBe('true');
    expect(armed.getByTestId('match-left-l2').getAttribute('aria-label')).toBe(
      `fish, ${bn['lesson.selected']}`,
    );

    function Drop() {
      const [gone, setGone] = useState(false);
      const left = gone ? LEFT.filter((item) => item.id !== 'l1') : LEFT;
      return (
        <>
          <MatchGrid
            left={left}
            right={RIGHT}
            pairs={{}}
            onChange={() => undefined}
            initialArmedLeftId="l1"
          />
          <Pressable accessibilityLabel="drop" onPress={() => setGone(true)}>
            <Text token="label-m">drop</Text>
          </Pressable>
        </>
      );
    }
    const dropped = renderWithTheme(<Drop />);
    expect(dropped.getByTestId('match-left-l1').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(dropped.getByRole('button', { name: 'drop' }));
    expect(dropped.queryByTestId('match-left-l1')).toBeNull();

    function Lock() {
      const [pairs, setPairs] = useState<Record<string, string>>({});
      return (
        <>
          <MatchGrid
            left={LEFT}
            right={RIGHT}
            pairs={pairs}
            onChange={() => undefined}
            initialArmedLeftId="l1"
          />
          <Pressable accessibilityLabel="lock" onPress={() => setPairs({ l1: 'r1' })}>
            <Text token="label-m">lock</Text>
          </Pressable>
        </>
      );
    }
    const locked = renderWithTheme(<Lock />);
    fireEvent.click(locked.getByRole('button', { name: 'lock' }));
    expect(locked.getByTestId('match-left-l1').getAttribute('aria-label')).toBe(
      `cat, ${bn['lesson.paired']}`,
    );
    expect(locked.getByTestId('match-left-l1').getAttribute('aria-selected')).toBe('true');
  });

  it('does nothing while the grid is disabled', () => {
    const onChange = vi.fn();
    const { getByTestId } = renderWithTheme(
      <MatchGrid left={LEFT} right={RIGHT} pairs={{}} onChange={onChange} disabled />,
    );
    fireEvent.click(getByTestId('match-left-l1'));
    fireEvent.click(getByTestId('match-right-r1'));
    expect(onChange).not.toHaveBeenCalled();
    expect(getByTestId('match-left-l1').getAttribute('aria-selected')).toBeNull();
  });
});
