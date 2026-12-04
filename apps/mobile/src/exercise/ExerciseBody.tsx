/**
 * One exercise, drawn with the learning components and reported upward as a
 * `SubmittedAnswer`. The shell around it — progress, hearts, the check button —
 * stays in the screen. This component does not grade.
 */
import { useState, type ReactNode } from 'react';
import type { Exercise, SubmittedAnswer } from '@boro/schemas';
import {
  AudioButton,
  BlankInput,
  MatchGrid,
  OptionChip,
  SpanPicker,
  Stack,
  Text,
  TileTray,
  useLocale,
  type BlankAnswer,
} from '@boro/ui';
import {
  initialDraft,
  noteDictationPlay,
  optionChipState,
  optionLabel,
  pairVerdicts,
  replayOpen,
  toSubmittedAnswer,
  wordFormTemplate,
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
    /** Wrong `match_pairs` only (P71). Left id → right id. */
    readonly expectedPairs?: Readonly<Record<string, string>>;
  } | null;
  readonly onAnswer: (answer: SubmittedAnswer | null) => void;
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
 * per attempt, so a re-asked item starts from an empty draft. That key is the
 * attempt, not the draft, so a keystroke does not remount the field.
 */
export function ExerciseBody({
  exercise,
  disabled = false,
  settled = null,
  onAnswer,
}: ExerciseBodyProps): ReactNode {
  const [draft, setDraft] = useState<AnswerDraft>(() => initialDraft(exercise));
  const { t } = useLocale();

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
    // A right answer omits the map, so the grid keeps the paired look.
    const verdicts =
      settled !== null && !settled.correct
        ? pairVerdicts(draft.pairs, settled.expectedPairs)
        : undefined;
    return (
      <MatchGrid
        left={matchItems(exercise.left)}
        right={matchItems(exercise.right)}
        pairs={draft.pairs}
        disabled={disabled}
        {...(verdicts !== undefined ? { verdicts } : {})}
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
        {...(exercise.gapLength !== undefined ? { gapLength: exercise.gapLength } : {})}
        value={value}
        disabled={disabled}
        onChange={(next) => publish({ type: 'fill_blank', value: next })}
      />
    );
  }

  if (exercise.type === 'type_translate_en' && draft.type === 'type_translate_en') {
    return (
      <Stack gap={4}>
        {/* sourceBn is the Bangla sentence. Text picks the Bangla line height when the string has Bangla. */}
        <Text token="body-l" testID="translate-source">
          {exercise.sourceBn}
        </Text>
        <EnglishField
          text={draft.text}
          disabled={disabled}
          onText={(text) => publish({ type: 'type_translate_en', text })}
        />
      </Stack>
    );
  }

  if (exercise.type === 'word_form' && draft.type === 'word_form') {
    return (
      <BlankInput
        template={wordFormTemplate(exercise.template, exercise.lemma)}
        chips={[]}
        {...(exercise.gapLength !== undefined ? { gapLength: exercise.gapLength } : {})}
        value={draft.text.length === 0 ? null : { kind: 'text', text: draft.text }}
        disabled={disabled}
        onChange={(next) => {
          const text = next !== null && next.kind === 'text' ? next.text : '';
          publish({ type: 'word_form', text });
        }}
      />
    );
  }

  if (exercise.type === 'dictation' && draft.type === 'dictation') {
    const open = replayOpen(draft.plays, exercise.maxReplays);
    return (
      <Stack gap={4}>
        <AudioButton
          uri={exercise.audio.url}
          {...(exercise.audio.lowQualityUrl !== undefined
            ? { lowQualityUri: exercise.audio.lowQualityUrl }
            : {})}
          disabled={disabled || !open}
          onPlay={() => {
            const next = noteDictationPlay(draft, exercise.maxReplays);
            if (next !== null) publish(next);
          }}
        />
        <Text token="label-m" color="text/secondary" testID="dictation-replays">
          {t('lesson.replays', { n: draft.plays, max: exercise.maxReplays })}
        </Text>
        <EnglishField
          text={draft.text}
          disabled={disabled}
          onText={(text) => publish({ type: 'dictation', text, plays: draft.plays })}
        />
      </Stack>
    );
  }

  if (exercise.type === 'mnemonic_recall' && draft.type === 'mnemonic_recall') {
    return (
      <Stack gap={4}>
        {/* Authored mnemonic (D12). Shown as written — nothing here generates one. */}
        <Text token="body-l" testID="mnemonic-text">
          {exercise.mnemonicText}
        </Text>
        <EnglishField
          text={draft.text}
          disabled={disabled}
          onText={(text) => publish({ type: 'mnemonic_recall', text })}
        />
      </Stack>
    );
  }

  if (exercise.type === 'error_correct' && draft.type === 'error_correct') {
    return (
      <SpanPicker
        sentence={exercise.sentence}
        value={{ span: draft.span, text: draft.text }}
        disabled={disabled}
        onChange={(next) => publish({ type: 'error_correct', span: next.span, text: next.text })}
      />
    );
  }

  // The draft and the exercise disagree — the parent should have remounted us.
  return <Text token="body-m">{t('lesson.unsupported')}</Text>;
}

/**
 * A single English line. `chips: []` is the text-field mode of `BlankInput` (P53),
 * so the typed types do not grow a second input. `fullWidth` keeps the field the
 * width of the card from the first frame — an inline `___` grows with the text
 * and the row re-wraps on every keystroke.
 */
function EnglishField({
  text,
  disabled,
  onText,
}: {
  readonly text: string;
  readonly disabled: boolean;
  readonly onText: (text: string) => void;
}): ReactNode {
  return (
    <BlankInput
      template="___"
      chips={[]}
      fullWidth
      value={text.length === 0 ? null : { kind: 'text', text }}
      disabled={disabled}
      onChange={(next) => {
        if (disabled) return;
        onText(next !== null && next.kind === 'text' ? next.text : '');
      }}
    />
  );
}
