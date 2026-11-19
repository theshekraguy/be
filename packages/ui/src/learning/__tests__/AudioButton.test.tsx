import { describe, expect, it, vi } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';
import { bn } from '@boro/i18n';
import { AudioProvider } from '../../platform/AudioProvider.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { AudioButton } from '../AudioButton.js';

const FULL = 'https://example.com/full.mp3';
const LOW = 'https://example.com/low.mp3';

function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('AudioButton', () => {
  it('plays the uri, shows playing, then returns to idle', async () => {
    const pending = deferred();
    const play = vi.fn(() => pending.promise);
    const stop = vi.fn();
    const { getByRole } = renderWithTheme(
      <AudioProvider play={play} stop={stop}>
        <AudioButton uri={FULL} />
      </AudioProvider>,
    );
    fireEvent.click(getByRole('button'));
    expect(play).toHaveBeenCalledWith(FULL);
    expect(getByRole('button').getAttribute('aria-busy')).toBe('true');
    expect(getByRole('button').getAttribute('aria-label')).toBe(
      `${bn['lesson.audioPlaying']}, ${bn['lesson.stopAudio']}`,
    );
    pending.resolve();
    await waitFor(() => {
      expect(getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.playAudio']);
    });
  });

  it('stops a clip in flight, and a late failure does not become the error state', async () => {
    const pending = deferred();
    const play = vi.fn(() => pending.promise);
    const stop = vi.fn();
    const { getByRole } = renderWithTheme(
      <AudioProvider play={play} stop={stop}>
        <AudioButton uri={FULL} />
      </AudioProvider>,
    );
    fireEvent.click(getByRole('button'));
    fireEvent.click(getByRole('button'));
    expect(stop).toHaveBeenCalled();
    expect(getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.playAudio']);
    pending.reject(new Error('late'));
    await waitFor(() => {
      expect(getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.playAudio']);
    });
  });

  it('shows an error when play rejects, and a second press tries again', async () => {
    const play = vi.fn(() => Promise.reject(new Error('unavailable')));
    const { getByRole } = renderWithTheme(
      <AudioProvider play={play} stop={() => undefined}>
        <AudioButton uri={FULL} />
      </AudioProvider>,
    );
    fireEvent.click(getByRole('button'));
    await waitFor(() => {
      expect(getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.audioError']);
    });
    fireEvent.click(getByRole('button'));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('uses the low-quality uri only in lite mode, when one was given', () => {
    const play = vi.fn(() => Promise.resolve());
    const lite = renderWithTheme(
      <AudioProvider play={play} stop={() => undefined}>
        <AudioButton uri={FULL} lowQualityUri={LOW} />
      </AudioProvider>,
      { lite: true },
    );
    fireEvent.click(lite.getByRole('button'));
    expect(play).toHaveBeenCalledWith(LOW);

    play.mockClear();
    const full = renderWithTheme(
      <AudioProvider play={play} stop={() => undefined}>
        <AudioButton uri={FULL} lowQualityUri={LOW} />
      </AudioProvider>,
    );
    fireEvent.click(full.getByRole('button'));
    expect(play).toHaveBeenCalledWith(FULL);

    play.mockClear();
    const missing = renderWithTheme(
      <AudioProvider play={play} stop={() => undefined}>
        <AudioButton uri={FULL} lowQualityUri="" />
      </AudioProvider>,
      { lite: true },
    );
    fireEvent.click(missing.getByRole('button'));
    expect(play).toHaveBeenCalledWith(FULL);
  });

  it('pins a phase for stories, and the inert provider does not throw', async () => {
    const play = vi.fn(() => Promise.resolve());
    const pinned = renderWithTheme(
      <AudioProvider play={play} stop={() => undefined}>
        <AudioButton uri={FULL} phase="error" />
      </AudioProvider>,
    );
    expect(pinned.getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.audioError']);
    fireEvent.click(pinned.getByRole('button'));
    expect(play).toHaveBeenCalledWith(FULL);
    expect(pinned.getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.audioError']);

    const playing = renderWithTheme(<AudioButton uri={FULL} phase="playing" />, {
      reduceMotion: true,
    });
    expect(playing.getByRole('button').getAttribute('aria-busy')).toBe('true');
    fireEvent.click(playing.getByRole('button'));

    const lite = renderWithTheme(<AudioButton uri={FULL} phase="playing" />, { lite: true });
    expect(lite.getByText(bn['lesson.audioPlaying'])).toBeTruthy();

    const idle = renderWithTheme(<AudioButton uri={FULL} />);
    fireEvent.click(idle.getByRole('button'));
    await waitFor(() => {
      expect(idle.getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.playAudio']);
    });
  });

  it('does not start a play while disabled, and a playing clip can still be stopped', () => {
    const play = vi.fn(() => Promise.resolve());
    const onPlay = vi.fn();
    const locked = renderWithTheme(
      <AudioProvider play={play} stop={() => undefined}>
        <AudioButton uri={FULL} disabled onPlay={onPlay} />
      </AudioProvider>,
    );
    fireEvent.click(locked.getByRole('button'));
    expect(play).not.toHaveBeenCalled();
    expect(onPlay).not.toHaveBeenCalled();
    expect(locked.getByRole('button').getAttribute('aria-disabled')).toBe('true');

    const pending = deferred();
    const stop = vi.fn();
    const playing = renderWithTheme(
      <AudioProvider play={() => pending.promise} stop={stop}>
        <AudioButton uri={FULL} phase="playing" disabled onPlay={onPlay} />
      </AudioProvider>,
    );
    fireEvent.click(playing.getByRole('button'));
    expect(stop).toHaveBeenCalled();
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('reports a play when one starts, and not when it is stopped', async () => {
    const pending = deferred();
    const onPlay = vi.fn();
    const { getByRole } = renderWithTheme(
      <AudioProvider play={() => pending.promise} stop={() => undefined}>
        <AudioButton uri={FULL} onPlay={onPlay} />
      </AudioProvider>,
    );
    fireEvent.click(getByRole('button'));
    expect(onPlay).toHaveBeenCalledTimes(1);
    fireEvent.click(getByRole('button'));
    expect(onPlay).toHaveBeenCalledTimes(1);
    pending.resolve();
    await waitFor(() => {
      expect(getByRole('button').getAttribute('aria-label')).toBe(bn['lesson.playAudio']);
    });
  });

  it('stops playback when the button unmounts', () => {
    const stop = vi.fn();
    const { unmount } = renderWithTheme(
      <AudioProvider play={() => Promise.resolve()} stop={stop}>
        <AudioButton uri={FULL} />
      </AudioProvider>,
    );
    const before = stop.mock.calls.length;
    unmount();
    expect(stop.mock.calls.length).toBeGreaterThan(before);
  });
});
