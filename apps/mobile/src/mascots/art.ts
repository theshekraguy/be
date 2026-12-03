/**
 * The mascot cast's drawings (`04 §1.2`), from `@boro/assets`. Ilu has one file
 * per expression (`04 §1.3`); the others have one canonical pose each so far.
 * Majhi and Jaal are tournament and win-back characters, v0.2 (`25 §2`).
 */
import chingri from '@boro/assets/mascots/chingri.svg';
import boroBhai from '@boro/assets/mascots/boro-bhai.svg';
import shapla from '@boro/assets/mascots/shapla.svg';
import kakra from '@boro/assets/mascots/kakra.svg';
import neutral from '@boro/assets/mascots/ilu/neutral.svg';
import happy from '@boro/assets/mascots/ilu/happy.svg';
import surprised from '@boro/assets/mascots/ilu/surprised.svg';
import worried from '@boro/assets/mascots/ilu/worried.svg';
import proud from '@boro/assets/mascots/ilu/proud.svg';
import thinking from '@boro/assets/mascots/ilu/thinking.svg';

export const MASCOTS = {
  /** Takes the blame for mistakes; waits with you while something loads. */
  chingri,
  /** Teaches in the "বুঝিয়ে দাও" sheet. */
  boroBhai,
  /** The forest guardian: tree stage-ups. */
  shapla,
  /** The examiner: checkpoint quizzes. */
  kakra,
  ilu: { neutral, happy, surprised, worried, proud, thinking },
} as const;
