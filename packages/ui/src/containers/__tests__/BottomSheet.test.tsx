import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '../../theme/ThemeProvider.js';
import { SoundProvider } from '../../platform/SoundProvider.js';
import { Text } from '../../primitives/Text.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { BottomSheet } from '../BottomSheet.js';

const label = 'বুঝিয়ে দাও';

describe('BottomSheet', () => {
  it('opens its children when visible', () => {
    renderWithTheme(
      <BottomSheet visible onClose={() => undefined} accessibilityLabel={label} testID="sheet">
        <Text token="body-m">শীটের ভিতর</Text>
      </BottomSheet>,
    );
    expect(screen.getByText('শীটের ভিতর')).toBeTruthy();
    expect(screen.getByTestId('sheet-panel')).toBeTruthy();
  });

  it('does not paint children when hidden', () => {
    renderWithTheme(
      <BottomSheet
        visible={false}
        onClose={() => undefined}
        accessibilityLabel={label}
        testID="sheet"
      >
        <Text token="body-m">লুকানো</Text>
      </BottomSheet>,
    );
    expect(screen.queryByText('লুকানো')).toBeNull();
  });

  it('closes on a scrim tap', () => {
    const onClose = vi.fn();
    renderWithTheme(
      <BottomSheet visible onClose={onClose} accessibilityLabel={label} testID="sheet">
        <Text token="body-m">ভিতর</Text>
      </BottomSheet>,
    );
    fireEvent.click(screen.getByTestId('sheet-scrim'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape / onRequestClose (Android back)', () => {
    const onClose = vi.fn();
    renderWithTheme(
      <BottomSheet visible onClose={onClose} accessibilityLabel={label} testID="sheet">
        <Text token="body-m">ভিতর</Text>
      </BottomSheet>,
    );
    // react-native-web Modal listens for Escape on keyup → onRequestClose.
    fireEvent.keyUp(document.body, { key: 'Escape', code: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('still opens under reduced motion and lite (no slide required)', () => {
    const quiet = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} accessibilityLabel={label}>
        <Text token="body-m">শান্ত</Text>
      </BottomSheet>,
      { reduceMotion: true, lite: true },
    );
    expect(screen.getByText('শান্ত')).toBeTruthy();
    quiet.unmount();

    renderWithTheme(
      <BottomSheet visible onClose={() => undefined} accessibilityLabel={label}>
        <Text token="body-m">ফেইড</Text>
      </BottomSheet>,
      { reduceMotion: true },
    );
    expect(screen.getByText('ফেইড')).toBeTruthy();
  });

  it('swishes when it opens and when it closes, and is silent on mount', () => {
    const play = vi.fn();
    const sheet = (visible: boolean) => (
      <ThemeProvider>
        <SoundProvider play={play}>
          <BottomSheet visible={visible} onClose={() => undefined} accessibilityLabel={label}>
            <Text token="body-m">শীটের ভিতর</Text>
          </BottomSheet>
        </SoundProvider>
      </ThemeProvider>
    );
    const { rerender } = render(sheet(false));
    expect(play).not.toHaveBeenCalled();
    rerender(sheet(true));
    expect(play).toHaveBeenLastCalledWith('sheetOpen');
    rerender(sheet(true));
    expect(play).toHaveBeenCalledTimes(1);
    rerender(sheet(false));
    expect(play).toHaveBeenLastCalledWith('sheetClose');
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('is silent when it mounts already open', () => {
    const play = vi.fn();
    render(
      <ThemeProvider>
        <SoundProvider play={play}>
          <BottomSheet visible onClose={() => undefined} accessibilityLabel={label}>
            <Text token="body-m">শীটের ভিতর</Text>
          </BottomSheet>
        </SoundProvider>
      </ThemeProvider>,
    );
    expect(play).not.toHaveBeenCalled();
  });
});
