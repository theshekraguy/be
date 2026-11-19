/**
 * One exercise, drawn with the learning components and reported upward as a
 * `SubmittedAnswer`. The shell around it — progress, hearts, the check button —
 * stays in the screen. This component does not grade.
 */
import { useState, type ReactNode } from 'react';
import { translate as t } from '@boro/i18n';
import type { Exercise, SubmittedAnswer } from '@boro/schemas';
import {
  AudioButton,
  BlankInput,
  MatchGrid,
  OptionChip,
  Stack,
  Text,
  TileTray,
  type BlankAnswer,
} from '@boro/ui';
import {
  optionChipState,
  optionLabel,
  toSubmittedAnswer,
  type AnswerDraft,
  type ChipMark,
} from './answer';

export interface ExerciseBodyProps {
  readonly exercise: Exercise;
  /** Locks the controls once a grade is in flight or on screen. */
  readonly disabled?: boolean;
  /**
   * Set once the server has answered. Chips take their correct / wrong skin;
   * the other types just stay locked, and the screen shows the expected text.
   */
  readonly settled?: {
    readonly correct: boolean;
    readonly expected?: string | readonly string[];
  } | null;
  readonly onAnswer: (answer: SubmittedAnswer | null) => void;
}

function initialDraft(exercise: Exercise): AnswerDraft {
  switch (exercise.type) {
    case 'mcq_text':
    case 'mcq_audio':
      return { type: exercise.type, optionId: null };
    case 'tap_build':
      return { type: 'tap_build', tokenIds: [] };
    case 'match_pairs':
      return { type: 'match_pairs', pairs: {}, leftCount: exercise.left.length };
    case 'fill_blank':
      return { type: 'fill_blank', value: null };
    default:
      return { type: 'unsupported' };
  }
}

function matchItems(
  options: readonly { readonly id: string; readonly text?: string; readonly textBn?: string }[],
): { readonly id: string; readonly text: string }[] {
  // An unlabelled cell is still tappable. Dropping it would make a pair the
  // learner can never complete, and the lesson could not finish (P37).
  // TODO(spec): an option with neither text nor textBn.
  return options.map((option) => ({ id: option.id, text: optionLabel(option) ?? option.id }));
}

/**
 * Maps an exercise onto its component. The parent remounts this with a `key`
 * per attempt, so a re-asked item starts from an empty draft.
 */
export function ExerciseBody({
  exercise,
  disabled = false,
  settled = null,
  onAnswer,
}: ExerciseBodyProps): ReactNode {
  const [draft, setDraft] = useState<AnswerDraft>(() => initialDraft(exercise));

  const publish = (next: AnswerDraft): void => {
    if (disabled) return;
    setDraft(next);
    onAnswer(toSubmittedAnswer(next));
  };

  if (draft.type === 'unsupported') {
    return <Text token="body-m">{t('lesson.unsupported')}</Text>;
  }

  if (
    (exercise.type === 'mcq_text' || exercise.type === 'mcq_audio') &&
    draft.type === exercise.type
  ) {
    const selectedId = draft.optionId;
    return (
      <Stack gap={3}>
        {exercise.type === 'mcq_audio' ? (
          <AudioButton
            uri={exercise.audio.url}
            {...(exercise.audio.lowQualityUrl !== undefined
              ? { lowQualityUri: exercise.audio.lowQualityUrl }
              : {})}
          />
        ) : null}
        {exercise.options.map((option) => {
          const label = optionLabel(option);
          if (label === null) return null;
          const state: ChipMark = optionChipState(option.id, selectedId, settled);
          return (
            <OptionChip
              key={option.id}
              id={option.id}
              label={label}
              state={state}
              disabled={disabled}
              onPress={(id) => publish({ type: exercise.type, optionId: id })}
            />
          );
        })}
      </Stack>
    );
  }

  if (exercise.type === 'tap_build' && draft.type === 'tap_build') {
    return (
      <TileTray
        tiles={exercise.tiles}
        answer={draft.tokenIds}
        disabled={disabled}
        onChange={(tokenIds) => publish({ type: 'tap_build', tokenIds })}
      />
    );
  }

  if (exercise.type === 'match_pairs' && draft.type === 'match_pairs') {
    return (
      <MatchGrid
        left={matchItems(exercise.left)}
        right={matchItems(exercise.right)}
        pairs={draft.pairs}
        disabled={disabled}
        onChange={(pairs) =>
          publish({ type: 'match_pairs', pairs, leftCount: exercise.left.length })
        }
      />
    );
  }

  if (exercise.type === 'fill_blank' && draft.type === 'fill_blank') {
    const value: BlankAnswer | null = draft.value;
    return (
      <BlankInput
        template={exercise.template}
        {...(exercise.chips !== undefined ? { chips: exercise.chips } : {})}
        value={value}
        disabled={disabled}
        onChange={(next) => publish({ type: 'fill_blank', value: next })}
      />
    );
  }

  // The draft and the exercise disagree — the parent should have remounted us.
  return <Text token="body-m">{t('lesson.unsupported')}</Text>;
}
