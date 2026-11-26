import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn, en } from '@boro/i18n';
import { radius, semantic, space } from '@boro/tokens';
import { LocaleProvider } from '../../i18n/LocaleProvider.js';
import { ICONS } from '../../primitives/Icon.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { PATH_NODE_CURRENT_SIZE, PATH_NODE_SIZE, PathNode } from '../PathNode.js';

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function disc(container: HTMLElement): HTMLElement {
  const node = container.querySelector('[data-testid="path-node-disc"]');
  if (node === null) throw new Error('no disc');
  return node as HTMLElement;
}

describe('PathNode', () => {
  it('takes its diameters from the space scale, with current the larger one', () => {
    expect(PATH_NODE_SIZE).toBe(space[11]);
    expect(PATH_NODE_CURRENT_SIZE).toBe(space[12]);
    expect(PATH_NODE_CURRENT_SIZE).toBeGreaterThan(PATH_NODE_SIZE);
  });

  it('paints a finished lesson with the success fill and a check, and opens it', () => {
    const onPress = vi.fn();
    const { getByRole, container } = renderWithTheme(
      <PathNode status="complete" title="বাজার" onPress={onPress} />,
    );
    const button = getByRole('button');
    expect(button.getAttribute('aria-label')).toBe(`বাজার, ${bn['path.lessonComplete']}`);
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
    expect(disc(container).style.width).toBe(`${PATH_NODE_SIZE}px`);
    expect(disc(container).style.backgroundColor).toBe(rgb(semantic.light['success/fill']));
    expect(disc(container).style.borderRadius).toBe(`${radius.pill}px`);
    expect(container.querySelector('path')?.getAttribute('d')).toBe(ICONS.check);
    expect(container.querySelector('path')?.getAttribute('stroke')).toBe(
      semantic.light['text/on-brand'],
    );
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('paints the current lesson larger, in the brand fill, with a play and Start beside it', () => {
    const onPress = vi.fn();
    const { getByRole, getByText, container } = renderWithTheme(
      <PathNode status="current" title="বাজার" onPress={onPress} />,
    );
    expect(getByRole('button').getAttribute('aria-label')).toBe(`বাজার, ${bn['lesson.start']}`);
    expect(getByText(bn['lesson.start'])).toBeTruthy();
    expect(disc(container).style.width).toBe(`${PATH_NODE_CURRENT_SIZE}px`);
    expect(disc(container).style.backgroundColor).toBe(rgb(semantic.light['brand/fill']));
    expect(container.querySelector('path')?.getAttribute('d')).toBe(ICONS.play);
    expect(container.querySelector('path')?.getAttribute('stroke')).toBe(
      semantic.light['text/on-brand'],
    );
    fireEvent.click(getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('locks with a sunken fill, a lock, and a hint, and does not open', () => {
    const onPress = vi.fn();
    const { getByRole, container } = renderWithTheme(
      <PathNode status="locked" title="বাজার" onPress={onPress} />,
    );
    const button = getByRole('button');
    expect(button.getAttribute('aria-label')).toBe(`বাজার, ${bn['path.lessonLocked']}`);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    const hintId = button.getAttribute('aria-describedby');
    expect(hintId).toBeTruthy();
    expect(container.querySelector(`#${CSS.escape(hintId ?? '')}`)?.textContent).toBe(
      bn['path.lockedHint'],
    );
    expect(disc(container).style.backgroundColor).toBe(rgb(semantic.light['bg/surface-sunken']));
    expect(container.querySelector('path')?.getAttribute('d')).toBe(ICONS.lock);
    expect(container.querySelector('path')?.getAttribute('stroke')).toBe(
      semantic.light['text/tertiary'],
    );
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('speaks the state alone when the lesson has no title', () => {
    const complete = renderWithTheme(<PathNode status="complete" />);
    expect(complete.getByRole('button').getAttribute('aria-label')).toBe(bn['path.lessonComplete']);

    const current = renderWithTheme(<PathNode status="current" title="  " />);
    expect(current.getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.start']);

    const locked = renderWithTheme(<PathNode status="locked" title="" />);
    expect(locked.getByRole('button').getAttribute('aria-label')).toBe(bn['path.lessonLocked']);
  });

  it('uses the English state words when the locale is English', () => {
    const { getByRole, getByText } = renderWithTheme(
      <LocaleProvider locale="en">
        <PathNode status="current" title="Market" />
      </LocaleProvider>,
    );
    expect(getByRole('button').getAttribute('aria-label')).toBe(`Market, ${en['lesson.start']}`);
    expect(getByText(en['lesson.start'])).toBeTruthy();
  });

  it('uses the dark-theme fills, still with the check on the success fill', () => {
    const complete = renderWithTheme(<PathNode status="complete" title="বাজার" />, {
      appearance: 'dark',
    });
    expect(disc(complete.container).style.backgroundColor).toBe(rgb(semantic.dark['success/fill']));
    expect(complete.container.querySelector('path')?.getAttribute('stroke')).toBe(
      semantic.dark['text/on-brand'],
    );

    const current = renderWithTheme(<PathNode status="current" />, { appearance: 'dark' });
    expect(disc(current.container).style.backgroundColor).toBe(rgb(semantic.dark['brand/fill']));
    expect(current.container.querySelector('path')?.getAttribute('d')).toBe(ICONS.play);
    expect(current.container.querySelector('path')?.getAttribute('stroke')).toBe(
      semantic.dark['text/on-brand'],
    );

    const locked = renderWithTheme(<PathNode status="locked" />, {
      appearance: 'dark',
      reduceMotion: true,
      lite: true,
    });
    expect(disc(locked.container).style.backgroundColor).toBe(
      rgb(semantic.dark['bg/surface-sunken']),
    );
    expect(locked.container.querySelector('path')?.getAttribute('d')).toBe(ICONS.lock);
  });
});
