/**
 * The sound-effects adapter (`25 §5`, `03 §14` "Sound effects"). Separate from
 * `audio.ts`, which plays one lesson clip at a time: a tap sound must never stop
 * the word the learner is listening to.
 *
 * One player per file, made on first use and kept, so a repeat restarts the same
 * short file instead of decoding it again (opening and closing a sheet share one). A sound is never load-bearing: when the
 * setting is off, or a player fails, nothing happens and nothing is reported.
 *
 * Only the sounds a v0.1 moment plays are imported, so only those are bundled.
 * The rest wait in `packages/assets/sfx` (README there says which and why).
 */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import type { HapticToken } from '@boro/tokens';
import type { PlayHaptic } from '@boro/ui';
import correct from '@boro/assets/sfx/correct.m4a';
import wrong from '@boro/assets/sfx/wrong.m4a';
import lessonComplete from '@boro/assets/sfx/lesson-complete.m4a';
import treeStageUp from '@boro/assets/sfx/tree-stage-up.m4a';
import tap from '@boro/assets/sfx/tap.m4a';
import achievement from '@boro/assets/sfx/achievement.m4a';
import sheet from '@boro/assets/sfx/sheet.m4a';
import { playHaptic } from './haptics';

const FILES = {
  correct,
  wrong,
  lessonComplete,
  treeStageUp,
  tap,
  achievement,
  // One short page turn for both, at the founder's ear (2026-12-03, `24 §5` P93): the
  // opening flip was too long.
  sheetOpen: sheet,
  sheetClose: sheet,
} as const;

export type SfxName = keyof typeof FILES;

/**
 * `25 §5`: the sounds follow the haptics map (`04 §5.4`), so every moment that
 * already has a haptic gets its sound from the same call. A token with no sound
 * here (an error, the tournament tokens of v0.2) stays silent.
 */
export const SFX_FOR_HAPTIC: Readonly<Partial<Record<HapticToken, SfxName>>> = {
  correct: 'correct',
  wrong: 'wrong',
  lessonComplete: 'lessonComplete',
  treeStageUp: 'treeStageUp',
  buttonPress: 'tap',
};

/** On until the settings read says otherwise (`03 §14`: default on). */
let enabled = true;
const players = new Map<(typeof FILES)[SfxName], AudioPlayer>();

/** Follows the learner's "Sound effects" setting. Turning it off stops nothing mid-sound: they are under 2 s. */
export function setSfxEnabled(on: boolean): void {
  enabled = on;
}

function playerFor(name: SfxName): AudioPlayer {
  const file = FILES[name];
  const existing = players.get(file);
  if (existing !== undefined) return existing;
  const made = createAudioPlayer(file);
  players.set(file, made);
  return made;
}

async function restart(name: SfxName): Promise<void> {
  try {
    const player = playerFor(name);
    await player.seekTo(0);
    player.play();
  } catch {
    // Silence is the correct fallback: a sound never blocks or explains anything.
  }
}

/** Plays `name` from its start, if sound effects are on. Never throws. */
export function playSfx(name: SfxName): void {
  if (!enabled) return;
  void restart(name);
}

/** What `HapticsProvider` gets: the haptic (inert in v0.1) and the moment's sound. */
export const playFeedback: PlayHaptic = (token) => {
  playHaptic(token);
  const name = SFX_FOR_HAPTIC[token];
  if (name !== undefined) playSfx(name);
};
