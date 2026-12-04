import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { fontFace, fontFamily, layout, space, typography } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { BlankInput, type BlankAnswer } from '../BlankInput.js';

const CHIPS = [
  { id: 'goes', text: 'goes' },
  { id: 'go', text: 'go' },
];

describe('BlankInput', () => {
  it('reports typed text, and keeps a second gap as text', () => {
    const onChange = vi.fn();
    const { getByTestId } = renderWithTheme(
      <BlankInput template="I ___ to ___ school" value={null} onChange={onChange} />,
    );
    expect(getByTestId('blank-before').textContent).toContain('I');
    expect(getByTestId('blank-after').textContent).toContain('___');
    fireEvent.change(getByTestId('blank-input'), { target: { value: 'like' } });
    expect(onChange).toHaveBeenCalledWith({ kind: 'text', text: 'like' });
  });

  it('puts the gap at the end when the template has none, and at the start when the marker leads', () => {
    const bare = renderWithTheme(
      <BlankInput template="hello" value={null} onChange={() => undefined} />,
    );
    expect(bare.getByTestId('blank-before').textContent).toContain('hello');
    expect(bare.queryByTestId('blank-after')).toBeNull();
    expect(bare.getByTestId('blank-input')).toBeTruthy();

    const leading = renderWithTheme(
      <BlankInput template="___ fish" value={null} onChange={() => undefined} />,
    );
    expect(leading.queryByTestId('blank-before')).toBeNull();
    expect(leading.getByTestId('blank-after').textContent).toContain('fish');
  });

  it('uses the Bangla face once the typed value contains Bangla', () => {
    const { getByTestId } = renderWithTheme(
      <BlankInput
        template="আমি ___।"
        value={{ kind: 'text', text: 'যাই' }}
        onChange={() => undefined}
      />,
    );
    expect((getByTestId('blank-input') as HTMLElement).style.fontFamily).toContain(
      fontFace(fontFamily.uiBangla, typography['body-l'].fontWeight),
    );
  });

  it('reports a chip id, replaces it, and clears it when the same chip is tapped again', () => {
    const onChange = vi.fn();
    const empty = renderWithTheme(
      <BlankInput template="She ___ home" chips={CHIPS} value={null} onChange={onChange} />,
    );
    expect(empty.queryByTestId('blank-input')).toBeNull();
    expect(empty.getByTestId('blank-slot').getAttribute('aria-label')).toBe(bn['lesson.blank']);
    fireEvent.click(empty.getByRole('radio', { name: 'goes' }));
    expect(onChange).toHaveBeenCalledWith({ kind: 'chip', id: 'goes' });

    const chosen = renderWithTheme(
      <BlankInput
        template="She ___ home"
        chips={CHIPS}
        value={{ kind: 'chip', id: 'goes' }}
        onChange={onChange}
      />,
    );
    expect(chosen.getByTestId('blank-slot').textContent).toContain('goes');
    fireEvent.click(chosen.getByRole('radio', { name: 'go' }));
    expect(onChange).toHaveBeenCalledWith({ kind: 'chip', id: 'go' });
    fireEvent.click(chosen.getByRole('radio', { name: `goes, ${bn['lesson.selected']}` }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('does not change a disabled gap, and an empty chip list stays typed', () => {
    const onChange = vi.fn();
    const locked = renderWithTheme(
      <BlankInput
        template="I ___ fish"
        value={{ kind: 'text', text: 'like' }}
        onChange={onChange}
        disabled
      />,
    );
    fireEvent.change(locked.getByTestId('blank-input'), { target: { value: 'liked' } });
    expect(onChange).not.toHaveBeenCalled();

    const none = renderWithTheme(
      <BlankInput template="I ___ fish" chips={[]} value={null} onChange={onChange} />,
    );
    expect(none.getByTestId('blank-input')).toBeTruthy();
  });

  it('gives a full-width field a stable width, and keeps the inline gap at its minimum', () => {
    function Wide() {
      const [value, setValue] = useState<BlankAnswer | null>(null);
      return <BlankInput template="___" fullWidth value={value} onChange={setValue} />;
    }
    const wide = renderWithTheme(<Wide />);
    const field = wide.getByTestId('blank-input') as HTMLInputElement;
    expect(field.style.width).toBe('100%');
    expect(wide.queryByTestId('blank-before')).toBeNull();
    fireEvent.change(field, { target: { value: 'I went to the market' } });
    expect((wide.getByTestId('blank-input') as HTMLInputElement).style.width).toBe('100%');
    expect(field.value).toBe('I went to the market');

    const gap = renderWithTheme(
      <BlankInput template="I ___ fish" value={null} onChange={() => undefined} />,
    );
    const inline = gap.getByTestId('blank-input') as HTMLElement;
    expect(inline.style.minWidth).toBe(`${space[10]}px`);
    expect(inline.style.width).not.toBe('100%');
  });

  it('keeps an inline typed gap at one width however long the word gets', () => {
    function Gap() {
      const [value, setValue] = useState<BlankAnswer | null>(null);
      return <BlankInput template="I ___ fish" chips={[]} value={value} onChange={setValue} />;
    }
    const gap = renderWithTheme(<Gap />);
    const width = `${layout.typedGapWidth}px`;
    expect((gap.getByTestId('blank-input') as HTMLElement).style.width).toBe(width);
    fireEvent.change(gap.getByTestId('blank-input'), { target: { value: 'vegetablesvegetables' } });
    expect((gap.getByTestId('blank-input') as HTMLElement).style.width).toBe(width);
  });

  it('keeps a controlled value the parent owns', () => {
    function Typed() {
      const [value, setValue] = useState<BlankAnswer | null>(null);
      return <BlankInput template="I ___ fish" value={value} onChange={setValue} />;
    }
    const { getByTestId } = renderWithTheme(<Typed />);
    fireEvent.change(getByTestId('blank-input'), { target: { value: 'like' } });
    expect((getByTestId('blank-input') as HTMLInputElement).value).toBe('like');
  });
});
