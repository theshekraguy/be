/**
 * The right/wrong cue — `04 §5.4` haptic plus its `25 §5` sound — once per graded
 * answer, for every exercise type.
 *
 * It used to live in `OptionChip`, on the chip's `selected` → `correct`/`wrong`
 * transition. Only `mcq_*` chips make that transition, so a chip gap, a tile line, a
 * typed answer, a match grid and a span pick were graded in silence (founder's phone
 * pass, 2026-12-04, `24 §5` P113). The screen that receives the grade plays it.
 */
import { useEffect, useRef } from 'react';
import { useHaptics } from '@boro/ui';
import { gradeCue } from './answer';

/** Plays the cue when a new grade arrives. One cue per response, never on a re-render. */
export function useGradeCue(graded: { readonly correct: boolean } | undefined): void {
  const play = useHaptics();
  const announced = useRef<object | undefined>(undefined);
  useEffect(() => {
    const cue = gradeCue(graded, announced.current);
    if (graded !== undefined) announced.current = graded;
    if (cue !== null) play(cue);
  }, [graded, play]);
}
