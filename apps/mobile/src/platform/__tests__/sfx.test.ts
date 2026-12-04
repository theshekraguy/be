import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The player is a device module. These tests stand in for it, so what is checked
 * is the adapter's own behaviour: which file a moment plays, one player per sound,
 * the setting, and that a failure stays silent.
 */
const { createAudioPlayer } = vi.hoisted(() => ({ createAudioPlayer: vi.fn() }));
vi.mock('expo-audio', () => ({ createAudioPlayer }));
// The haptic half of `playFeedback` has its own tests (`haptics.test.ts`).
vi.mock('../haptics', () => ({ playHaptic: vi.fn() }));

import { SFX_FOR_HAPTIC, playFeedback, playSfx, setSfxEnabled } from '../sfx';

interface FakePlayer {
  readonly seekTo: ReturnType<typeof vi.fn>;
  readonly play: ReturnType<typeof vi.fn>;
}

function fakePlayer(): FakePlayer {
  return { seekTo: vi.fn(() => Promise.resolve()), play: vi.fn() };
}

/** Let `seekTo`'s promise settle so `play` has run. */
async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

// Players are cached for the module's life, so each test plays sounds no earlier test has.
describe('sfx', () => {
  beforeEach(() => {
    setSfxEnabled(true);
  });

  it('makes one player per sound and restarts it from the top on every play', async () => {
    const player = fakePlayer();
    createAudioPlayer.mockReturnValueOnce(player);
    const before = createAudioPlayer.mock.calls.length;

    playSfx('lessonComplete');
    await settle();
    playSfx('lessonComplete');
    await settle();

    expect(createAudioPlayer.mock.calls.length - before).toBe(1);
    expect(player.seekTo).toHaveBeenCalledWith(0);
    expect(player.play).toHaveBeenCalledTimes(2);
  });

  it('plays the one page-turn file for opening and closing a sheet, through one player', async () => {
    const player = fakePlayer();
    createAudioPlayer.mockReturnValueOnce(player);
    const before = createAudioPlayer.mock.calls.length;

    playSfx('sheetOpen');
    await settle();
    playSfx('sheetClose');
    await settle();

    expect(createAudioPlayer.mock.calls.length - before).toBe(1);
    expect(player.play).toHaveBeenCalledTimes(2);
  });

  it('plays nothing while the setting is off, and plays again once it is on', async () => {
    const player = fakePlayer();
    createAudioPlayer.mockReturnValueOnce(player);
    setSfxEnabled(false);
    playSfx('tap');
    await settle();
    expect(player.play).not.toHaveBeenCalled();

    setSfxEnabled(true);
    playSfx('tap');
    await settle();
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it('stays silent when the player cannot be made or cannot seek', async () => {
    createAudioPlayer.mockImplementationOnce(() => {
      throw new Error('no audio');
    });
    expect(() => playSfx('achievement')).not.toThrow();
    await settle();

    const stuck = { seekTo: vi.fn(() => Promise.reject(new Error('seek'))), play: vi.fn() };
    createAudioPlayer.mockReturnValueOnce(stuck);
    expect(() => playSfx('achievement')).not.toThrow();
    await settle();
    expect(stuck.play).not.toHaveBeenCalled();
  });

  it('gives each haptic moment its sound, and leaves errors and tournament tokens silent', async () => {
    expect(SFX_FOR_HAPTIC).toEqual({
      correct: 'correct',
      wrong: 'wrong',
      lessonComplete: 'lessonComplete',
      treeStageUp: 'treeStageUp',
      buttonPress: 'tap',
    });

    const player = fakePlayer();
    createAudioPlayer.mockReturnValueOnce(player);
    const before = createAudioPlayer.mock.calls.length;
    playFeedback('wrong');
    await settle();
    expect(player.play).toHaveBeenCalledTimes(1);

    playFeedback('error');
    playFeedback('overtake');
    await settle();
    expect(createAudioPlayer.mock.calls.length - before).toBe(1);
  });
});
