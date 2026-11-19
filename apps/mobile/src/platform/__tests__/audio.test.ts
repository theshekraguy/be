import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The player is a device module. These tests stand in for it so the promise
 * `AudioButton` waits on — finish, stop, or failure — is the one the adapter
 * actually settles.
 */
type Status = { error: string | null; didJustFinish: boolean };
type Handler = (status: Status) => void;

const { createAudioPlayer } = vi.hoisted(() => ({
  createAudioPlayer: vi.fn(),
}));

vi.mock('expo-audio', () => ({
  createAudioPlayer,
}));

import { playClip, stopClip } from '../audio';

function installPlayer(): {
  play: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  unsub: ReturnType<typeof vi.fn>;
  emit: (status: Status) => void;
} {
  const play = vi.fn();
  const remove = vi.fn();
  const unsub = vi.fn();
  let handler: Handler | null = null;
  createAudioPlayer.mockImplementationOnce(() => ({
    play,
    remove,
    addListener: (_event: string, next: Handler) => {
      handler = next;
      return { remove: unsub };
    },
  }));
  return {
    play,
    remove,
    unsub,
    emit: (status) => {
      if (handler === null) throw new Error('no listener');
      handler(status);
    },
  };
}

beforeEach(() => {
  stopClip();
  createAudioPlayer.mockReset();
});

describe('playClip', () => {
  it('resolves when the clip finishes, and releases the player', async () => {
    const player = installPlayer();
    const done = playClip('https://cdn.example/a.m4a');
    expect(createAudioPlayer).toHaveBeenCalledWith('https://cdn.example/a.m4a');
    expect(player.play).toHaveBeenCalledOnce();
    player.emit({ error: null, didJustFinish: false });
    player.emit({ error: '', didJustFinish: true });
    await expect(done).resolves.toBeUndefined();
    expect(player.remove).toHaveBeenCalledOnce();
    expect(player.unsub).toHaveBeenCalledOnce();
  });

  it('rejects when the player reports an error, without keeping the message', async () => {
    const player = installPlayer();
    const done = playClip('https://cdn.example/bad.m4a');
    player.emit({ error: 'https://cdn.example/bad.m4a failed', didJustFinish: false });
    await expect(done).rejects.toThrow('audio');
    // A late finish after the failure must not reject twice.
    player.emit({ error: null, didJustFinish: true });
    expect(player.remove).toHaveBeenCalledOnce();
  });

  it('resolves when the clip is stopped, and a new play stops the previous one', async () => {
    const first = installPlayer();
    const firstDone = playClip('https://cdn.example/1.m4a');
    const second = installPlayer();
    const secondDone = playClip('https://cdn.example/2.m4a');
    await expect(firstDone).resolves.toBeUndefined();
    expect(first.remove).toHaveBeenCalledOnce();
    stopClip();
    await expect(secondDone).resolves.toBeUndefined();
    expect(second.remove).toHaveBeenCalledOnce();
    expect(second.play).toHaveBeenCalledOnce();
  });

  it('rejects when the player cannot be created, and when play throws', async () => {
    createAudioPlayer.mockImplementationOnce(() => {
      throw new Error('no player');
    });
    await expect(playClip('https://cdn.example/a.m4a')).rejects.toThrow('no player');

    const player = installPlayer();
    player.play.mockImplementationOnce(() => {
      throw 'boom';
    });
    await expect(playClip('https://cdn.example/a.m4a')).rejects.toThrow('audio');
    expect(player.remove).toHaveBeenCalledOnce();
  });
});

describe('stopClip', () => {
  it('does nothing when no clip is playing', () => {
    expect(() => stopClip()).not.toThrow();
    expect(createAudioPlayer).not.toHaveBeenCalled();
  });
});
