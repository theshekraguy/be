import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { layout, radius } from '@boro/tokens';
import type { AdminWordDetail, AdminWordMnemonic, AdminWordSense } from '@boro/schemas';
import { Box, Button, Card, HStack, Stack, Text, spaceAt, useTheme } from '@boro/ui';
import { AdminApiError } from './api';
import { copy, wordsCandidate, wordsEmptyStatus, wordsLastReview, wordsSense } from './copy';
import { formatContentUpdated } from './content';
import {
  BANDS,
  CEFR_LEVELS,
  PICK_KEYS,
  WORD_QUEUE_STATUSES,
  approveWord,
  draftFromWord,
  fetchWord,
  fetchWordQueue,
  initialPicks,
  isWordQueueStatus,
  patchWord,
  pickByKey,
  pickedIds,
  rejectWord,
  togglePick,
  wordActionMessage,
  wordEdits,
  wordGapLines,
  wordKey,
  wordKeyAction,
  wordProgress,
  wordQueueKey,
  wordQueueQuery,
  type WordDraft,
  type WordKeyAction,
  type WordQueueStatus,
} from './words';
import { ErrorRetry, PageHeader, ProblemBox, useControlStyle, type ControlScript } from './ui';

type Outcome = 'approved' | 'rejected' | 'skipped';
type Tally = Readonly<Record<Outcome, number>>;
const NO_TALLY: Tally = { approved: 0, rejected: 0, skipped: 0 };

/**
 * The word editor (`20 §5.3` screen 1, `21 §7`, T-071, AQ33). One word at a time from
 * the review queue, most frequent first. Approve, reject and skip move to the next
 * word; a skipped word comes back the next time the queue loads. The server decides
 * whether this role may make each change.
 */
export function WordsPage(): ReactNode {
  const [status, setStatus] = useState<WordQueueStatus>('in_review');
  const [index, setIndex] = useState(0);
  const [tally, setTally] = useState<Tally>(NO_TALLY);

  const queue = useInfiniteQuery({
    queryKey: wordQueueKey(status),
    queryFn: ({ pageParam }) => fetchWordQueue(wordQueueQuery(status, pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.nextCursor === null ? undefined : last.nextCursor),
    retry: false,
  });

  const entries = queue.data?.pages.flatMap((page) => page.data) ?? [];
  const total = queue.data?.pages[0]?.total ?? 0;
  const current = entries[index];
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = queue;
  const needsNextPage = current === undefined && hasNextPage && !isFetchingNextPage;

  useEffect(() => {
    if (needsNextPage) void fetchNextPage();
  }, [needsNextPage, fetchNextPage]);

  function onStatus(next: WordQueueStatus): void {
    if (next === status) return;
    setStatus(next);
    setIndex(0);
    setTally(NO_TALLY);
  }

  function onDone(outcome: Outcome): void {
    setTally((t) => ({ ...t, [outcome]: t[outcome] + 1 }));
    setIndex((i) => i + 1);
  }

  const done = tally.approved + tally.rejected + tally.skipped;

  return (
    <Stack gap={5}>
      <HStack justify="space-between" align="flex-start" gap={4} wrap>
        <PageHeader title={copy.wordsTitle} description={copy.screenAbout.words} />
        <Text token="label-l">
          {`${copy.wordsQueue} ${wordProgress(Math.min(done + 1, total), total)} · ${tally.approved} ${copy.wordsApproved} · ${tally.rejected} ${copy.wordsRejected} · ${tally.skipped} ${copy.wordsSkipped}`}
        </Text>
      </HStack>
      <HStack gap={5} align="flex-end" wrap justify="space-between">
        <QueueFilter status={status} onChange={onStatus} />
        <Shortcuts />
      </HStack>
      {queue.isError && queue.error instanceof AdminApiError && queue.error.status === 401 ? (
        <Navigate to="/login" replace />
      ) : queue.isPending || needsNextPage || (current === undefined && isFetchingNextPage) ? (
        <Text token="body-m">{copy.loading}</Text>
      ) : queue.isError ? (
        <ErrorRetry onRetry={() => void queue.refetch()} />
      ) : current === undefined ? (
        <Card>
          <Text token="body-m">
            {status === 'in_review' ? copy.wordsEmptyReview : wordsEmptyStatus(status)}
          </Text>
        </Card>
      ) : (
        <WordReview key={current.id} id={current.id} onDone={onDone} />
      )}
    </Stack>
  );
}

function QueueFilter({
  status,
  onChange,
}: {
  readonly status: WordQueueStatus;
  readonly onChange: (status: WordQueueStatus) => void;
}): ReactNode {
  const control = useControlStyle();
  return (
    <Stack gap={2}>
      <label htmlFor="words-status">
        <Text token="label-m" color="text/secondary">
          {copy.contentStatus}
        </Text>
      </label>
      <select
        id="words-status"
        value={status}
        onChange={(event) => {
          const value = event.target.value;
          if (isWordQueueStatus(value)) onChange(value);
        }}
        style={control}
      >
        {WORD_QUEUE_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </Stack>
  );
}

/** The keys, each in its own key cap, so the line reads at a glance. */
function Shortcuts(): ReactNode {
  return (
    <section aria-label={copy.wordsKeysLabel}>
      <HStack gap={4} wrap align="center">
        {copy.wordsKeys.map((shortcut) => (
          <HStack key={shortcut.keys} gap={2} align="center">
            <Box
              background="bg/surface-sunken"
              borderColor="border/hairline"
              borderRadius="xs"
              paddingX={2}
              paddingY={1}
            >
              <Text token="label-m">{shortcut.keys}</Text>
            </Box>
            <Text token="body-m" color="text/secondary">
              {shortcut.does}
            </Text>
          </HStack>
        ))}
      </HStack>
    </section>
  );
}

function WordReview({
  id,
  onDone,
}: {
  readonly id: string;
  readonly onDone: (outcome: Outcome) => void;
}): ReactNode {
  const word = useQuery({ queryKey: wordKey(id), queryFn: () => fetchWord(id), retry: false });
  if (word.isError && word.error instanceof AdminApiError && word.error.status === 401) {
    return <Navigate to="/login" replace />;
  }
  if (word.isPending) return <Text token="body-m">{copy.loading}</Text>;
  if (word.isError) return <ErrorRetry onRetry={() => void word.refetch()} />;
  return (
    <WordForm
      word={word.data}
      onDone={onDone}
      onReload={async () => {
        await word.refetch();
      }}
    />
  );
}

/** `INPUT`, `TEXTAREA` and `SELECT` take typed keys; the bare shortcuts stay out of them. */
function isTextField(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

function WordForm({
  word,
  onDone,
  onReload,
}: {
  readonly word: AdminWordDetail;
  readonly onDone: (outcome: Outcome) => void;
  readonly onReload: () => Promise<void>;
}): ReactNode {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // The draft follows the server's version: a save or a reload replaces it. Picks and
  // the note belong to this visit to the word and survive a save.
  const [base, setBase] = useState(word);
  const [draft, setDraft] = useState<WordDraft>(() => draftFromWord(word));
  if (base !== word) {
    setBase(word);
    setDraft(draftFromWord(word));
  }
  const [picks, setPicks] = useState(() => initialPicks(word));
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  /** A polite line after a save: what happened, cleared by the next edit. */
  const [saved, setSaved] = useState<string | null>(null);
  /** What a `WORD_NOT_READY` refusal said is missing (NQ5), shown under the message. */
  const [gaps, setGaps] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const inReview = word.status === 'in_review';

  async function run(kind: 'approve' | 'reject' | 'skip' | 'save'): Promise<void> {
    if (busyRef.current) return;
    const edits = wordEdits(word, draft);
    if (edits.kind === 'invalid') {
      setMessage(copy.wordsBlankField);
      return;
    }
    const reason = note.trim();
    if (kind === 'reject' && reason.length === 0) {
      setMessage(copy.wordsRejectNeedsNote);
      noteRef.current?.focus();
      return;
    }
    if (kind === 'save' && edits.kind === 'none') {
      setMessage(null);
      setGaps([]);
      setSaved(copy.wordsNothingToSave);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    setGaps([]);
    setSaved(null);
    try {
      // Unsaved edits are saved first, so moving on never loses them.
      let version = word.updatedAt;
      if (edits.kind === 'edit') {
        const saved = await patchWord(word.id, { expectedUpdatedAt: version, ...edits.body });
        queryClient.setQueryData(wordKey(word.id), saved);
        version = saved.updatedAt;
      }
      if (kind === 'save') setSaved(copy.wordsSaved);
      if (kind === 'approve') {
        await approveWord(word.id, {
          expectedUpdatedAt: version,
          mnemonicIds: pickedIds(picks),
          ...(reason.length > 0 ? { note: reason } : {}),
        });
        onDone('approved');
      } else if (kind === 'reject') {
        await rejectWord(word.id, { expectedUpdatedAt: version, note: reason });
        onDone('rejected');
      } else if (kind === 'skip') {
        onDone('skipped');
      }
    } catch (err: unknown) {
      if (err instanceof AdminApiError && err.status === 401) {
        await navigate({ to: '/login', replace: true });
        return;
      }
      setMessage(wordActionMessage(err));
      setGaps(wordGapLines(word, err));
      if (err instanceof AdminApiError && err.status === 409) await onReload();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function act(action: WordKeyAction): void {
    switch (action.kind) {
      case 'approve':
        if (inReview) void run('approve');
        return;
      case 'reject':
        if (inReview) void run('reject');
        return;
      case 'skip':
        void run('skip');
        return;
      case 'pick':
        setPicks((current) => pickByKey(word, current, action.index));
        return;
      case 'leave-field':
        return;
    }
  }

  // The window listener is added once; it calls whatever `act` this render made.
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const inField = isTextField(event.target);
      const action = wordKeyAction(event, inField);
      if (action === null) return;
      event.preventDefault();
      if (action.kind === 'leave-field') {
        if (inField) event.target.blur();
        return;
      }
      actRef.current(action);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /** Every edit goes through here, so a "Saved." line never outlives the next change. */
  function editDraft(change: (d: WordDraft) => WordDraft): void {
    setSaved(null);
    setDraft(change);
  }

  function setSense(senseId: string, field: keyof WordDraft['senses'][string], value: string) {
    editDraft((d) => {
      const sense = d.senses[senseId];
      if (sense === undefined) return d;
      return { ...d, senses: { ...d.senses, [senseId]: { ...sense, [field]: value } } };
    });
  }

  function setExample(exampleId: string, field: 'textEn' | 'textBn', value: string) {
    editDraft((d) => {
      const example = d.examples[exampleId];
      if (example === undefined) return d;
      return { ...d, examples: { ...d.examples, [exampleId]: { ...example, [field]: value } } };
    });
  }

  const meta = [
    word.pos.join(', '),
    word.cefr ?? copy.wordsNone,
    word.band ?? copy.wordsNone,
    `${copy.wordsFrequency} ${word.frequencyRank ?? copy.wordsNone}`,
    word.status,
  ].join(' · ');

  return (
    <Stack gap={5}>
      <Stack gap={1}>
        <Text token="display-m" accessibilityRole="header">
          {word.lemma}
        </Text>
        <Text token="body-m" color="text/secondary">
          {word.syllabification === null ? meta : `${word.syllabification} · ${meta}`}
        </Text>
        {word.lastReview !== null ? (
          <Text token="body-s" color="text/secondary">
            {wordsLastReview(
              word.lastReview.decision,
              word.lastReview.by,
              formatContentUpdated(word.lastReview.at),
              word.lastReview.note,
            )}
          </Text>
        ) : null}
      </Stack>

      <HStack gap={3} wrap align="flex-end">
        <SelectField
          id="word-cefr"
          label={copy.wordsCefr}
          value={draft.cefr}
          options={CEFR_LEVELS}
          onChange={(value) => editDraft((d) => ({ ...d, cefr: value as WordDraft['cefr'] }))}
        />
        <SelectField
          id="word-band"
          label={copy.wordsBand}
          value={draft.band}
          options={BANDS}
          onChange={(value) => editDraft((d) => ({ ...d, band: value as WordDraft['band'] }))}
        />
        <TextField
          id="word-ipa-gb"
          label={copy.wordsIpaGb}
          value={draft.ipaGb}
          script="ipa"
          inRow
          onChange={(value) => editDraft((d) => ({ ...d, ipaGb: value }))}
        />
        <AudioButton />
        <TextField
          id="word-ipa-us"
          label={copy.wordsIpaUs}
          value={draft.ipaUs}
          script="ipa"
          inRow
          onChange={(value) => editDraft((d) => ({ ...d, ipaUs: value }))}
        />
        <AudioButton />
      </HStack>
      <Text token="body-s" color="text/secondary">
        {copy.wordsAudioUnavailable}
      </Text>

      <TextField
        id="word-family"
        label={copy.wordsFamily}
        value={draft.wordFamily}
        multiline
        onChange={(value) => editDraft((d) => ({ ...d, wordFamily: value }))}
      />

      {word.senses.map((sense, senseIndex) => (
        <SenseEditor
          key={sense.id}
          sense={sense}
          keyed={senseIndex === 0}
          draft={draft}
          picked={picks[sense.id] ?? null}
          onSense={setSense}
          onExample={setExample}
          onPick={(mnemonicId) => setPicks((current) => togglePick(current, sense.id, mnemonicId))}
        />
      ))}

      <Stack gap={1}>
        <Text token="label-m" color="text/secondary">
          {copy.wordsPacks}
        </Text>
        <Text token="body-m">
          {word.packs.length === 0 ? copy.wordsNoPacks : word.packs.map((p) => p.slug).join(', ')}
        </Text>
      </Stack>

      <TextField
        id="word-note"
        label={copy.wordsNote}
        value={note}
        multiline
        inputRef={noteRef}
        onChange={(value) => {
          setSaved(null);
          setNote(value);
        }}
      />

      {message !== null ? (
        <ProblemBox message={message} lines={gaps} listLabel={copy.wordsNotReady} />
      ) : null}

      <HStack gap={3} wrap align="center">
        {inReview ? (
          <>
            <Button label={copy.wordsApprove} disabled={busy} onPress={() => void run('approve')} />
            <Button
              label={copy.wordsReject}
              variant="secondary"
              disabled={busy}
              onPress={() => void run('reject')}
            />
          </>
        ) : null}
        <Button
          label={inReview ? copy.wordsSkip : copy.wordsNext}
          variant="secondary"
          disabled={busy}
          onPress={() => void run('skip')}
        />
        <Button
          label={copy.wordsSave}
          variant="plain"
          disabled={busy}
          onPress={() => void run('save')}
        />
        {/* Always mounted, so a screen reader hears the line when it is filled in. */}
        <div role="status" aria-live="polite">
          {saved !== null ? (
            <Text token="body-m" color="success/text">
              {saved}
            </Text>
          ) : null}
        </div>
      </HStack>
    </Stack>
  );
}

/**
 * The narrowest a field in a row gets before the row wraps it onto its own line:
 * a quarter of the learner web column, wide enough for an IPA string or a short phrase.
 */
const FIELD_MIN_WIDTH = layout.contentMaxWidth / 4;

function SenseEditor({
  sense,
  keyed,
  draft,
  picked,
  onSense,
  onExample,
  onPick,
}: {
  readonly sense: AdminWordSense;
  /** The first sense: the number keys pick its candidates. */
  readonly keyed: boolean;
  readonly draft: WordDraft;
  readonly picked: string | null;
  readonly onSense: (senseId: string, field: keyof WordDraft['senses'][string], v: string) => void;
  readonly onExample: (exampleId: string, field: 'textEn' | 'textBn', v: string) => void;
  readonly onPick: (mnemonicId: string) => void;
}): ReactNode {
  const form = draft.senses[sense.id];
  if (form === undefined) return null;
  return (
    <section aria-label={wordsSense(sense.ordinal, sense.pos)}>
      <Card>
        <Stack gap={4}>
          <Text token="title-s" accessibilityRole="header">
            {wordsSense(sense.ordinal, sense.pos)}
          </Text>
          <TextField
            id={`sense-def-${sense.id}`}
            label={copy.wordsDefinition}
            value={form.defSimpleEn}
            onChange={(v) => onSense(sense.id, 'defSimpleEn', v)}
          />
          <TextField
            id={`sense-gloss-${sense.id}`}
            label={copy.wordsGloss}
            value={form.glossBn}
            script="bangla"
            onChange={(v) => onSense(sense.id, 'glossBn', v)}
          />
          <TextField
            id={`sense-gloss2-${sense.id}`}
            label={copy.wordsGloss2}
            value={form.glossBn2}
            script="bangla"
            onChange={(v) => onSense(sense.id, 'glossBn2', v)}
          />
          <TextField
            id={`sense-bd-note-${sense.id}`}
            label={copy.wordsBdErrorNote}
            value={form.bdErrorNote}
            multiline
            script="bangla"
            onChange={(v) => onSense(sense.id, 'bdErrorNote', v)}
          />
          <TextField
            id={`sense-coll-${sense.id}`}
            label={copy.wordsCollocations}
            value={form.collocations}
            multiline
            onChange={(v) => onSense(sense.id, 'collocations', v)}
          />
          {sense.synonyms.length > 0 || sense.antonyms.length > 0 ? (
            <Text token="body-s" color="text/secondary">
              {`${copy.wordsSynonyms}: ${sense.synonyms.join(', ') || copy.wordsNone} · ${copy.wordsAntonyms}: ${sense.antonyms.join(', ') || copy.wordsNone}`}
            </Text>
          ) : null}
          {sense.examples.map((example) => {
            const ex = draft.examples[example.id];
            if (ex === undefined) return null;
            return (
              <HStack key={example.id} gap={3} wrap align="flex-end">
                <TextField
                  id={`example-en-${example.id}`}
                  label={`${copy.wordsExampleEn} ${example.ordinal}`}
                  value={ex.textEn}
                  inRow
                  onChange={(v) => onExample(example.id, 'textEn', v)}
                />
                <TextField
                  id={`example-bn-${example.id}`}
                  label={`${copy.wordsExampleBn} ${example.ordinal}`}
                  value={ex.textBn}
                  script="bangla"
                  inRow
                  onChange={(v) => onExample(example.id, 'textBn', v)}
                />
                <AudioButton />
              </HStack>
            );
          })}
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {copy.wordsMnemonics}
            </Text>
            {sense.mnemonics.length === 0 ? (
              <Text token="body-m">{copy.wordsNoMnemonics}</Text>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: spaceAt(3) }}>
                {sense.mnemonics.map((m, i) => (
                  <Candidate
                    key={m.id}
                    mnemonic={m}
                    label={wordsCandidate(i, m.technique, keyed && i < PICK_KEYS)}
                    selected={picked === m.id}
                    onPick={() => onPick(m.id)}
                  />
                ))}
              </div>
            )}
          </Stack>
        </Stack>
      </Card>
    </section>
  );
}

function Candidate({
  mnemonic,
  label,
  selected,
  onPick,
}: {
  readonly mnemonic: AdminWordMnemonic;
  readonly label: string;
  readonly selected: boolean;
  readonly onPick: () => void;
}): ReactNode {
  const theme = useTheme();
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      style={{
        flex: '1 1 0',
        minWidth: 0,
        // A `<button>` centres its content vertically; the cards read top-down.
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-start',
        textAlign: 'left',
        cursor: 'pointer',
        padding: spaceAt(4),
        borderRadius: radius.md,
        borderStyle: 'solid',
        // The same 1px hairline `Box` paints. Selection is also said in words (the label),
        // so it never rests on colour alone.
        borderWidth: 1,
        borderColor: selected ? theme.colors['brand/text'] : theme.colors['border/hairline'],
        backgroundColor: selected ? theme.colors['brand/tint'] : theme.colors['bg/surface'],
      }}
    >
      <Stack gap={2}>
        <Text token="label-m" color="text/secondary">
          {[
            label,
            mnemonic.status === 'live' ? copy.wordsLive : null,
            selected ? copy.wordsPicked : null,
          ]
            .filter((part) => part !== null)
            .join(' · ')}
        </Text>
        <Text token="body-l">{mnemonic.body}</Text>
        {mnemonic.bridge !== null ? (
          <Text token="body-s" color="text/secondary">
            {mnemonic.bridge}
          </Text>
        ) : null}
      </Stack>
    </button>
  );
}

/**
 * Inline audio (`21 §7`). Off: a `media_assets` id has no playable URL in v0.1 (AQ33),
 * so the control is shown disabled rather than hidden — the reviewer knows it is missing.
 */
function AudioButton(): ReactNode {
  // `Button` stretches to the row's height; this keeps it level with the inputs.
  return (
    <Box style={{ alignSelf: 'flex-end' }}>
      <Button label={copy.wordsPlay} variant="secondary" size="sm" disabled />
    </Box>
  );
}

/**
 * A labelled field. `inRow` is for fields that share an `HStack` (the IPA row, an
 * example's English and Bangla): they split the row's width. In a vertical stack a
 * field must keep its natural height — a zero flex-basis there collapsed every sense
 * field onto the next, so a click landed in the wrong input.
 */
function TextField({
  id,
  label,
  value,
  multiline = false,
  script = 'latin',
  inRow = false,
  inputRef,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly multiline?: boolean;
  readonly script?: ControlScript;
  readonly inRow?: boolean;
  readonly inputRef?: Ref<HTMLTextAreaElement>;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const control = useControlStyle(script);
  const lang = script === 'bangla' ? 'bn' : 'en';
  return (
    <Stack
      gap={2}
      testID={`field-${id}`}
      {...(inRow ? { grow: true, style: { flexBasis: 0, minWidth: FIELD_MIN_WIDTH } } : {})}
    >
      <label htmlFor={id}>
        <Text token="label-m" color="text/secondary">
          {label}
        </Text>
      </label>
      {multiline ? (
        <textarea
          id={id}
          ref={inputRef}
          value={value}
          lang={lang}
          onChange={(event) => onChange(event.target.value)}
          style={{
            ...control,
            minHeight: layout.adminTextAreaMinHeight,
            resize: 'vertical',
            paddingTop: spaceAt(2),
            paddingBottom: spaceAt(2),
          }}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          lang={lang}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          style={control}
        />
      )}
    </Stack>
  );
}

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly string[];
  readonly onChange: (value: string) => void;
}): ReactNode {
  const control = useControlStyle();
  return (
    <Stack gap={2}>
      <label htmlFor={id}>
        <Text token="label-m" color="text/secondary">
          {label}
        </Text>
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        style={control}
      >
        <option value="">{copy.wordsNone}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </Stack>
  );
}
