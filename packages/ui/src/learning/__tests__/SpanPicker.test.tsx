import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { semantic } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import {
  applySpanTap,
  selectionFromSpan,
  sentenceTokens,
  spanFromSelection,
  SpanPicker,
  type SpanPickerValue,
} from '../SpanPicker.js';

/** "I  like fish." — double space, and the full stop stays on the last word. */
const SENTENCE = 'I  like fish.';

function faceInk(face: HTMLElement): string {
  const node = [...face.querySelectorAll('*')].find((el) => (el as HTMLElement).style.color !== '');
  if (node === undefined) throw new Error('no ink');
  return (node as HTMLElement).style.color;
}

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe('sentenceTokens', () => {
  it('keeps punctuation on the word and skips a double space without trimming', () => {
    expect(sentenceTokens(SENTENCE)).toEqual([
      { text: 'I', start: 0, end: 1 },
      { text: 'like', start: 3, end: 7 },
      { text: 'fish.', start: 8, end: 13 },
    ]);
    expect(sentenceTokens('  hello,  world! ')).toEqual([
      { text: 'hello,', start: 2, end: 8 },
      { text: 'world!', start: 10, end: 16 },
    ]);
    expect(sentenceTokens('   ')).toEqual([]);
    expect(sentenceTokens('')).toEqual([]);
  });
});

describe('applySpanTap', () => {
  it('selects one word, extends, ignores the interior and the start, then shrinks and clears', () => {
    const one = applySpanTap(null, 0, 3);
    expect(one).toEqual({ lo: 0, hi: 0 });
    const range = applySpanTap(one, 2, 3);
    expect(range).toEqual({ lo: 0, hi: 2 });
    expect(applySpanTap(range, 1, 3)).toBe(range);
    expect(applySpanTap(range, 0, 3)).toBe(range);
    expect(applySpanTap(range, 2, 3)).toEqual({ lo: 0, hi: 1 });
    expect(applySpanTap({ lo: 0, hi: 0 }, 0, 3)).toBeNull();
  });

  it('extends toward a word before the selection, and ignores an index that is not a token', () => {
    expect(applySpanTap({ lo: 2, hi: 2 }, 0, 3)).toEqual({ lo: 0, hi: 2 });
    const selection = { lo: 1, hi: 1 };
    expect(applySpanTap(selection, -1, 3)).toBe(selection);
    expect(applySpanTap(selection, 3, 3)).toBe(selection);
    expect(applySpanTap(selection, 1.5, 3)).toBe(selection);
    expect(applySpanTap(null, 4, 3)).toBeNull();
  });
});

describe('spanFromSelection', () => {
  const tokens = sentenceTokens(SENTENCE);

  it('covers the words and the spaces between them, and nothing outside', () => {
    expect(spanFromSelection(tokens, { lo: 0, hi: 2 })).toEqual({ start: 0, end: 13 });
    expect(spanFromSelection(tokens, { lo: 1, hi: 1 })).toEqual({ start: 3, end: 7 });
    expect(spanFromSelection(tokens, null)).toBeNull();
    expect(spanFromSelection(tokens, { lo: 0, hi: 9 })).toBeNull();
    expect(spanFromSelection(tokens, { lo: 2, hi: 1 })).toBeNull();
  });

  it('reads a span back only when both ends sit on token edges', () => {
    expect(selectionFromSpan(tokens, { start: 0, end: 13 })).toEqual({ lo: 0, hi: 2 });
    expect(selectionFromSpan(tokens, { start: 1, end: 7 })).toBeNull();
    expect(selectionFromSpan(tokens, null)).toBeNull();
    expect(selectionFromSpan(tokens, { start: 3, end: 1 })).toBeNull();
  });
});

describe('SpanPicker', () => {
  function Harness({
    sentence = SENTENCE,
    disabled = false,
    onChange,
  }: {
    readonly sentence?: string;
    readonly disabled?: boolean;
    readonly onChange?: (value: SpanPickerValue) => void;
  }) {
    const [value, setValue] = useState<SpanPickerValue>({ span: null, text: '' });
    return (
      <SpanPicker
        sentence={sentence}
        value={value}
        disabled={disabled}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
    );
  }

  it('selects one word, extends to a range, shrinks from the end, and clears', () => {
    const onChange = vi.fn();
    const { getByTestId, getByRole } = renderWithTheme(<Harness onChange={onChange} />);
    expect(getByTestId('span-sentence').style.flexWrap).toBe('wrap');

    fireEvent.click(getByTestId('span-token-0'));
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 0, end: 1 }, text: '' });
    expect(
      getByRole('button', { name: `I, ${bn['lesson.selected']}` }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(getByTestId('span-face-0').style.backgroundColor).toBe(
      rgb(semantic.light['brand/fill']),
    );
    expect(getByTestId('span-face-1').style.backgroundColor).toBe(
      rgb(semantic.light['bg/surface']),
    );
    expect(getByTestId('span-face-0').style.borderColor).toBe(rgb(semantic.light['brand/fill']));
    expect(getByTestId('span-face-1').style.borderColor).toBe(rgb(semantic.light['border/strong']));
    expect(faceInk(getByTestId('span-face-0'))).toBe(rgb(semantic.light['text/on-brand']));
    expect(faceInk(getByTestId('span-face-1'))).toBe(rgb(semantic.light['text/primary']));

    fireEvent.click(getByTestId('span-token-2'));
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 0, end: 13 }, text: '' });
    expect(getByRole('button', { name: `fish., ${bn['lesson.selected']}` })).toBeTruthy();

    onChange.mockClear();
    fireEvent.click(getByTestId('span-token-1'));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(getByTestId('span-token-2'));
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 0, end: 7 }, text: '' });
    fireEvent.click(getByTestId('span-token-1'));
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 0, end: 1 }, text: '' });
    fireEvent.click(getByTestId('span-token-0'));
    expect(onChange).toHaveBeenLastCalledWith({ span: null, text: '' });
  });

  it('keeps the replacement text across a tap, and the span across typing', () => {
    const onChange = vi.fn();
    const { getByTestId } = renderWithTheme(<Harness onChange={onChange} />);
    fireEvent.click(getByTestId('span-token-1'));
    fireEvent.change(getByTestId('blank-input'), { target: { value: 'love' } });
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 3, end: 7 }, text: 'love' });
    fireEvent.click(getByTestId('span-token-2'));
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 3, end: 13 }, text: 'love' });
  });

  it('says to tap then type, and leaves the field disabled until a span is chosen', () => {
    const onChange = vi.fn();
    const { getByTestId, getByText } = renderWithTheme(<Harness onChange={onChange} />);
    expect(getByText(bn['lesson.spanHint'])).toBeTruthy();
    const field = getByTestId('blank-input') as HTMLInputElement;
    expect(field).toBeTruthy();
    expect(field.style.width).toBe('100%');
    expect(field.placeholder).toBe(bn['lesson.spanPlaceholder']);
    fireEvent.change(field, { target: { value: 'love' } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(getByTestId('span-token-1'));
    fireEvent.change(getByTestId('blank-input'), { target: { value: 'love' } });
    expect(onChange).toHaveBeenLastCalledWith({ span: { start: 3, end: 7 }, text: 'love' });
  });

  it('does not change a locked sentence, and a blank sentence is only the field', () => {
    const onChange = vi.fn();
    const locked = renderWithTheme(<Harness disabled onChange={onChange} />);
    fireEvent.click(locked.getByTestId('span-token-0'));
    fireEvent.change(locked.getByTestId('blank-input'), { target: { value: 'love' } });
    expect(onChange).not.toHaveBeenCalled();

    const empty = renderWithTheme(<Harness sentence="   " onChange={onChange} />);
    expect(empty.queryByTestId('span-token-0')).toBeNull();
    expect(empty.getByTestId('blank-input')).toBeTruthy();
  });
});
