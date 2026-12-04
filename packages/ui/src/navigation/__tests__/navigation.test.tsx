import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { NavBar, StatusChip, TopBar } from '../Bars.js';
import { TabBar, type TabBarItem } from '../TabBar.js';

function items(active: string, onPress = vi.fn()): TabBarItem[] {
  return [
    {
      key: 'home',
      label: 'বাড়ি',
      icon: 'home',
      active: active === 'home',
      onPress,
      testID: 'tab-home',
    },
    {
      key: 'learn',
      label: 'শেখো',
      icon: 'path',
      active: active === 'learn',
      onPress,
      testID: 'tab-learn',
    },
    {
      key: 'me',
      label: 'আমি',
      icon: 'profile',
      active: active === 'me',
      onPress,
      testID: 'tab-me',
    },
  ];
}

describe('TabBar (04 §6.6)', () => {
  it('shows every tab with its label — never icon-only', () => {
    renderWithTheme(<TabBar items={items('home')} testID="bar" />);
    expect(screen.getByText('বাড়ি')).toBeTruthy();
    expect(screen.getByText('শেখো')).toBeTruthy();
    expect(screen.getByText('আমি')).toBeTruthy();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  it('marks exactly the active tab as selected', () => {
    renderWithTheme(<TabBar items={items('learn')} />);
    expect(screen.getByTestId('tab-learn').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('tab-home').getAttribute('aria-selected')).toBe('false');
  });

  it('reports the press of a tab', () => {
    const onPress = vi.fn();
    renderWithTheme(<TabBar items={items('home', onPress)} />);
    fireEvent.click(screen.getByTestId('tab-me'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders the active icon after the pill so it paints above on web', () => {
    renderWithTheme(<TabBar items={items('home')} />);
    const pill = screen.getByTestId('tab-home-pill');
    const icon = screen.getByTestId('tab-home-icon');
    expect(pill.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(icon.style.position).toBe('relative');
  });
});

describe('TopBar, NavBar, StatusChip (04 §6.7, §6.12)', () => {
  it('TopBar titles the screen as a header and holds its right-hand items', () => {
    renderWithTheme(
      <TopBar
        title="বড় ইলিশ"
        right={
          <StatusChip
            icon="flame"
            value="3"
            accessibilityLabel="৩ দিনের স্ট্রিক"
            onPress={() => undefined}
            testID="chip"
          />
        }
      />,
    );
    expect(screen.getByRole('heading').textContent).toBe('বড় ইলিশ');
    expect(screen.getByTestId('chip')).toBeTruthy();
  });

  it('a status chip is a labelled button that explains itself on press', () => {
    const onPress = vi.fn();
    renderWithTheme(
      <StatusChip
        icon="pearl"
        value="12"
        accessibilityLabel="১২টা মুক্তা"
        onPress={onPress}
        testID="chip"
      />,
    );
    const chip = screen.getByTestId('chip');
    expect(chip.getAttribute('aria-label')).toBe('১২টা মুক্তা');
    expect(screen.getByText('12')).toBeTruthy();
    fireEvent.click(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('a status chip marks a provisional number with a dot only while syncing (05 §8.3)', () => {
    renderWithTheme(
      <>
        <StatusChip
          icon="flame"
          value="3"
          accessibilityLabel="৩ দিন"
          onPress={() => undefined}
          testID="settled"
        />
        <StatusChip
          icon="pearl"
          value="12"
          accessibilityLabel="১২টা মুক্তা, সিঙ্ক বাকি"
          onPress={() => undefined}
          syncing
          testID="provisional"
        />
      </>,
    );
    expect(screen.queryByTestId('settled-syncing')).toBeNull();
    expect(screen.getByTestId('provisional-syncing')).toBeTruthy();
    expect(screen.getByTestId('provisional').getAttribute('aria-label')).toBe(
      '১২টা মুক্তা, সিঙ্ক বাকি',
    );
  });

  it('NavBar has a named back button', () => {
    const onBack = vi.fn();
    renderWithTheme(<NavBar title="সেটিংস" backLabel="ফিরে যাও" onBack={onBack} testID="nav" />);
    const back = screen.getByTestId('nav-back');
    expect(back.getAttribute('aria-label')).toBe('ফিরে যাও');
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading').textContent).toBe('সেটিংস');
  });
});
