import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { Banner } from '../Banner.js';
import { ListRow } from '../ListRow.js';

describe('ListRow (04 §6.10)', () => {
  it('is a link named by its label and value, and opens on press', () => {
    const onPress = vi.fn();
    renderWithTheme(
      <ListRow icon="trophy" label="অর্জন" value="৩টা খোলা" onPress={onPress} testID="row" />,
    );
    const row = screen.getByTestId('row');
    expect(row.getAttribute('aria-label')).toBe('অর্জন, ৩টা খোলা');
    expect(screen.getByText('৩টা খোলা')).toBeTruthy();
    fireEvent.click(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows a detail line when given one', () => {
    renderWithTheme(<ListRow label="রিপোর্ট" detail="এই সপ্তাহ" onPress={() => undefined} />);
    expect(screen.getByText('এই সপ্তাহ')).toBeTruthy();
  });
});

describe('Banner (04 §6.11)', () => {
  it('announces its message politely and runs its one action', () => {
    const onAction = vi.fn();
    renderWithTheme(
      <Banner
        icon="offline"
        message="ইন্টারনেট নেই"
        actionLabel="আবার চেষ্টা"
        onAction={onAction}
        testID="banner"
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('ইন্টারনেট নেই');
    fireEvent.click(screen.getByTestId('banner-action'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('has no action button without an action', () => {
    renderWithTheme(<Banner message="শুধু খবর" testID="banner" />);
    expect(screen.queryByTestId('banner-action')).toBeNull();
  });
});
