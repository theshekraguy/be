import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import { duration } from '@boro/tokens';
import { Text } from '../../primitives/Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { Toast } from '../Toast.js';

const label = 'অর্জন খুলেছে, প্রথম ধরা';

function toast(onDismiss: () => void) {
  return (
    <Toast accessibilityLabel={label} onDismiss={onDismiss}>
      <Text token="body-m">অর্জন খুলেছে</Text>
    </Toast>
  );
}

describe('Toast', () => {
  it('renders its content and announces it politely', () => {
    const { getByText, getByRole, container } = renderWithTheme(toast(() => undefined));
    expect(getByText('অর্জন খুলেছে')).toBeTruthy();
    expect(getByRole('button').getAttribute('aria-label')).toBe(label);
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it('dismisses on tap, once', () => {
    const onDismiss = vi.fn();
    const { getByRole } = renderWithTheme(toast(onDismiss));
    fireEvent.click(getByRole('button'));
    fireEvent.click(getByRole('button'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses itself after the toast duration, and not before', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    renderWithTheme(toast(onDismiss));
    act(() => {
      vi.advanceTimersByTime(duration.toastDismiss - 1);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(duration.toastDismiss);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('flow layout stays in document flow instead of covering siblings', () => {
    const { container } = renderWithTheme(
      <Toast accessibilityLabel={label} onDismiss={() => undefined} layout="flow">
        <Text token="body-m">অর্জন খুলেছে</Text>
      </Toast>,
    );
    const host = container.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(host.style.position).not.toBe('absolute');
  });
});
