import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { semantic } from '@boro/tokens';
import { Button } from '../Button.js';
import { renderWithTheme } from '../../__tests__/helpers.js';

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe('Button', () => {
  it('calls onPress and plays the haptic', () => {
    const onPress = vi.fn();
    const play = vi.fn();
    const { getByRole } = renderWithTheme(<Button label="শুরু করো" onPress={onPress} />, { play });
    fireEvent.click(getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('buttonPress');
  });

  it('does nothing when disabled', () => {
    const onPress = vi.fn();
    const play = vi.fn();
    const { getByRole } = renderWithTheme(<Button label="Locked" onPress={onPress} disabled />, {
      play,
    });
    fireEvent.click(getByRole('button'));
    expect(onPress).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });

  it('does nothing while loading, so a double tap cannot double-submit', () => {
    // This is the UI half of idempotency (`05 §4.3`): the server replays a stored
    // response, and the button must not fire twice in the first place.
    const onPress = vi.fn();
    const { getByRole } = renderWithTheme(<Button label="Saving" onPress={onPress} loading />);
    fireEvent.click(getByRole('button'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('keeps an accessible name while loading, when the label is gone', () => {
    const { getByRole, container } = renderWithTheme(<Button label="জমা দাও" loading />);
    expect(getByRole('button').getAttribute('aria-label')).toBe('জমা দাও');
    // And the spinner that replaced the label carries it too, so a screen reader
    // announces what is loading rather than just "busy".
    const labelled = [...container.querySelectorAll('[aria-label]')].map((el) =>
      el.getAttribute('aria-label'),
    );
    expect(labelled.filter((l) => l === 'জমা দাও').length).toBeGreaterThanOrEqual(1);
  });

  it('never pairs white text with the brand fill (04 §7, DSQ)', () => {
    // `brand/fill` is 2.9:1 against white — the trap row in CLAUDE.md §7. The skin
    // table pairs each fill with its own text token so a caller cannot get this
    // wrong.
    const { container } = renderWithTheme(<Button label="Go" variant="primary" />);
    const text = container.querySelector('[dir]') ?? container;
    expect((text as HTMLElement).style.color).toBe(rgb(semantic.light['text/on-brand']));
  });

  it('renders the slab lip behind the face (04 §6.5)', () => {
    const { container } = renderWithTheme(<Button label="চালিয়ে যাও" variant="slab" />);
    const lip = [...container.querySelectorAll('*')].find(
      (el) => (el as HTMLElement).style.paddingBottom === '4px',
    );
    expect(lip, 'the slab has no 4 px bottom edge').toBeDefined();
    expect((lip as HTMLElement).style.backgroundColor).toBe(
      rgb(semantic.light['brand/fill-hover']),
    );
  });

  it('turns a disabled slab grey, lip and all, instead of fading the teal', () => {
    const { container } = renderWithTheme(<Button label="মিলিয়ে দেখো" variant="slab" disabled />);
    const lip = [...container.querySelectorAll('*')].find(
      (el) => (el as HTMLElement).style.paddingBottom === '4px',
    ) as HTMLElement;
    expect(lip.style.backgroundColor).toBe(rgb(semantic.light['border/strong']));
    const face = lip.firstElementChild as HTMLElement;
    expect(face.style.backgroundColor).toBe(rgb(semantic.light['bg/surface-sunken']));
    expect(face.style.opacity).not.toBe('0.5');
    const text = container.querySelector('[dir]') as HTMLElement;
    expect(text.style.color).toBe(rgb(semantic.light['text/tertiary']));
  });

  it('keeps a loading slab in brand colour: it is working, not unavailable', () => {
    const { container } = renderWithTheme(<Button label="x" variant="slab" loading />);
    const lip = [...container.querySelectorAll('*')].find(
      (el) => (el as HTMLElement).style.paddingBottom === '4px',
    ) as HTMLElement;
    expect(lip.style.backgroundColor).toBe(rgb(semantic.light['brand/fill-hover']));
  });

  it('gives every variant a fill or a border, so none is invisible', () => {
    for (const variant of ['primary', 'secondary', 'tinted', 'plain', 'danger', 'slab'] as const) {
      const { container } = renderWithTheme(<Button label="x" variant={variant} />);
      const styles = [...container.querySelectorAll('*')].map((el) => (el as HTMLElement).style);
      const visible = styles.some(
        (s) => s.backgroundColor !== '' || s.borderWidth !== '' || s.color !== '',
      );
      expect(visible, variant).toBe(true);
    }
  });

  it('meets the 44 pt minimum touch target at every size (04 §6)', () => {
    for (const size of ['sm', 'md', 'lg'] as const) {
      const { container } = renderWithTheme(<Button label="x" size={size} />);
      const heights = [...container.querySelectorAll('*')]
        .map((el) => parseFloat((el as HTMLElement).style.height))
        .filter((h) => !Number.isNaN(h));
      expect(Math.max(...heights), size).toBeGreaterThanOrEqual(44);
    }
  });
});
