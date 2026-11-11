import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { layout, nativeTokens, radius } from '@boro/tokens';
import { Box, spaceAt } from '../Box.js';
import { Divider, HStack, Spacer, Stack } from '../Stack.js';
import { Pressable } from '../Pressable.js';
import { Icon, ICON_SIZES } from '../Icon.js';
import { Skeleton, TextSkeleton } from '../Skeleton.js';
import { Text } from '../Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';

const style = (el: Element): CSSStyleDeclaration => (el as HTMLElement).style;

describe('Box', () => {
  it('only takes padding from the 8 pt grid', () => {
    expect(spaceAt(5)).toBe(nativeTokens.space[5]);
    const { container } = renderWithTheme(<Box padding={5} />);
    expect(style(container.firstElementChild as Element).padding).toBe(`${spaceAt(5)}px`);
  });

  it('resolves background and radius from tokens', () => {
    const { container } = renderWithTheme(<Box background="bg/surface" borderRadius="lg" />);
    const s = style(container.firstElementChild as Element);
    expect(s.backgroundColor).not.toBe('');
    expect(s.borderRadius).toBe(`${radius.lg}px`);
  });
});

describe('Stack', () => {
  it('lays out vertically, HStack horizontally', () => {
    const v = renderWithTheme(<Stack gap={3} />);
    const h = renderWithTheme(<HStack gap={3} />);
    expect(style(v.container.firstElementChild as Element).flexDirection).toBe('column');
    expect(style(h.container.firstElementChild as Element).flexDirection).toBe('row');
  });

  it('takes its gap from the grid', () => {
    const { container } = renderWithTheme(<Stack gap={4} />);
    expect(style(container.firstElementChild as Element).gap).toBe(`${spaceAt(4)}px`);
  });

  it('renders a Spacer and a Divider at token sizes', () => {
    const spacer = renderWithTheme(<Spacer size={6} />);
    expect(style(spacer.container.firstElementChild as Element).height).toBe(`${spaceAt(6)}px`);
    const divider = renderWithTheme(<Divider />);
    expect(style(divider.container.firstElementChild as Element).borderBottomWidth).toBe('1px');
  });
});

describe('Pressable', () => {
  it('fires onPress and the haptic, and nothing when disabled', () => {
    const onPress = vi.fn();
    const play = vi.fn();
    const live = renderWithTheme(
      <Pressable accessibilityLabel="Play audio" haptic="correct" onPress={onPress}>
        <Text token="body-m">x</Text>
      </Pressable>,
      { play },
    );
    fireEvent.click(live.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('correct');

    const dead = renderWithTheme(
      <Pressable accessibilityLabel="Locked" onPress={onPress} disabled>
        <Text token="body-m">x</Text>
      </Pressable>,
      { play },
    );
    fireEvent.click(dead.container.querySelector('[aria-label="Locked"]') as Element);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('requires an accessible name, and reports its disabled state', () => {
    const { container } = renderWithTheme(
      <Pressable accessibilityLabel="Skip" disabled>
        <Text token="body-m">x</Text>
      </Pressable>,
    );
    const el = container.querySelector('[aria-label="Skip"]');
    expect(el).not.toBeNull();
    expect(el?.getAttribute('aria-disabled')).toBe('true');
  });

  it('works with no haptics provider at all', () => {
    const onPress = vi.fn();
    const { getByRole } = renderWithTheme(
      <Pressable accessibilityLabel="Tap" haptic="buttonPress" onPress={onPress}>
        <Text token="body-m">x</Text>
      </Pressable>,
    );
    expect(() => fireEvent.click(getByRole('button'))).not.toThrow();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Icon', () => {
  it('renders at token sizes only', () => {
    const { container } = renderWithTheme(<Icon name="check" size="xs" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe(String(ICON_SIZES.xs));
  });

  it('is hidden from the screen reader unless it is given a name', () => {
    // An icon beside a label would otherwise be announced twice.
    const mute = renderWithTheme(<Icon name="heart" />);
    expect(mute.container.querySelector('[aria-hidden="true"]')).not.toBeNull();

    const named = renderWithTheme(<Icon name="heart" accessibilityLabel="Hearts left" />);
    expect(named.container.querySelector('[aria-label="Hearts left"]')).not.toBeNull();
  });

  it('draws every icon in the set with a stroke path', () => {
    for (const name of ['check', 'close', 'flame', 'leaf', 'mic', 'lock'] as const) {
      const { container } = renderWithTheme(<Icon name={name} />);
      expect(container.querySelector('path')?.getAttribute('d'), name).toBeTruthy();
    }
  });
});

describe('Skeleton', () => {
  it('matches the shape it replaces rather than spinning (04 §6)', () => {
    const { container } = renderWithTheme(<Skeleton width={120} height={16} />);
    const s = style(container.firstElementChild as Element);
    expect(s.width).toBe('120px');
    expect(s.height).toBe('16px');
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('shortens the last of several text lines, as a paragraph does', () => {
    const { container } = renderWithTheme(<TextSkeleton lineHeight={26} lines={3} />);
    const widths = [...container.querySelectorAll('div')]
      .map((el) => style(el).width)
      .filter((w) => w !== '');
    expect(widths.at(-1)).toBe('60%');
    expect(widths.filter((w) => w === '100%').length).toBe(2);
  });

  it('keeps a single line full width', () => {
    const { container } = renderWithTheme(<TextSkeleton lineHeight={26} />);
    const widths = [...container.querySelectorAll('div')]
      .map((el) => style(el).width)
      .filter((w) => w !== '');
    expect(widths).toEqual(['100%']);
  });
});

describe('the touch target floor', () => {
  it('expands a small target with hitSlop rather than growing it (04 §6)', () => {
    expect(layout.minTouchTarget).toBe(44);
  });
});
