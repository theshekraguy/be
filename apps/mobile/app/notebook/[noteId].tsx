import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { C } from '@boro/learning-engine';
import { NOTE_LIMITS, type NoteMarkType } from '@boro/schemas';
import { layout, radius, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  HStack,
  NavBar,
  Pressable,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import { analytics } from '../../src/analytics/analytics';
import { ANSWER_SCROLL_TAPS } from '../../src/exercise/keyboard';
import { Field } from '../../src/notebook/Field';
import { FormatToolbar, RichTextInput, type ShownRuns } from '../../src/notebook/RichTextInput';
import {
  activeMarks,
  applyTextChange,
  docFromEditor,
  editorFromDoc,
  fieldShowsEdit,
  inList,
  toggleBullet,
  toggleMark,
  type EditorState,
  type Selection,
} from '../../src/notebook/editor';
import {
  NOTEBOOK_FOLDERS_KEY,
  NOTEBOOK_KEY,
  notebookDeps,
  notebookOpenKey,
  notebookRemote,
  notebookStore,
} from '../../src/notebook/live';
import type { LocalFolder } from '../../src/notebook/store';
import { deleteNote, openNote, saveNote } from '../../src/notebook/sync';
import {
  folderNameOf,
  saveStatusKey,
  seedOf,
  type EditorSeed,
  type SaveStatus,
} from '../../src/notebook/view';
import { singleParam } from '../../src/vocab/view';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-l'].lineHeightBn ?? typography['body-l'].lineHeight;

/**
 * One note (`03 RV-7`, T-047b): a title, the rich body (bold, italic, highlight, bullet
 * lists — DBQ14, P125), and its folder. It saves itself a moment after the learner stops
 * typing and again on leaving; every save is kept on the phone and sent through the
 * outbox (I2, P127), so it works the same with the radio off.
 *
 * Note links (`06 §7.6`) are kept as the server has them and not shown: the API takes
 * them, but linking needs a word/lesson picker no task has specified (`TODO(spec)`).
 */
export default function NoteScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const params = useLocalSearchParams<{
    noteId: string | string[];
    new?: string | string[];
    folder?: string | string[];
  }>();
  const id = singleParam(params.noteId) ?? '';
  const isNew = singleParam(params.new) === '1';
  const startFolder = singleParam(params.folder);

  const opened = useQuery({
    queryKey: notebookOpenKey(id),
    queryFn: () => openNote(notebookDeps(), notebookRemote(), id, isNew),
    // Read once per visit: the editor owns the note while open, and a later visit must
    // not be handed this visit's copy from the cache.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
  const folders = useQuery({
    queryKey: NOTEBOOK_FOLDERS_KEY,
    queryFn: () => notebookStore.folders(),
    retry: false,
  });

  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/notebook');
  }, [router]);

  const seed: EditorSeed | null =
    opened.data === undefined
      ? null
      : opened.data.kind === 'note'
        ? seedOf(opened.data.note)
        : opened.data.kind === 'new'
          ? (() => {
              const blank = seedOf(null);
              return { ...blank, draft: { ...blank.draft, folderId: startFolder } };
            })()
          : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('notebook.title')}
        backLabel={t('nav.back')}
        onBack={back}
        testID="note-nav"
      />
      {opened.isPending ? (
        <Box padding={5}>
          <EditorSkeleton />
        </Box>
      ) : seed === null ? (
        <Box padding={5}>
          <Card>
            <Text token="body-m" testID="note-missing">
              {t('notebook.notFound')}
            </Text>
          </Card>
        </Box>
      ) : (
        <NoteEditor key={id} id={id} seed={seed} folders={folders.data ?? []} onDeleted={back} />
      )}
    </View>
  );
}

function NoteEditor({
  id,
  seed,
  folders,
  onDeleted,
}: {
  readonly id: string;
  readonly seed: EditorSeed;
  readonly folders: readonly LocalFolder[];
  readonly onDeleted: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState(seed.draft.title);
  const [editor, setEditor] = useState<EditorState>(() => editorFromDoc(seed.draft.doc));
  // What the field was last sent; it lags `editor` while typing needs no echo (P156).
  const [shown, setShown] = useState<ShownRuns>(() => ({ state: editor, edition: 0 }));
  const [folderId, setFolderId] = useState<string | null>(seed.draft.folderId);
  const [selection, setSelection] = useState<Selection>({ start: 0, end: 0 });
  const [caretRequest, setCaretRequest] = useState<Selection | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // What the next save writes, read outside React's render (timers, unmount).
  const latest = useRef({ title, editor, folderId });
  latest.current = { title, editor, folderId };
  const selectionRef = useRef(selection);
  const dirty = useRef(false);
  const deleted = useRef(false);
  const chain = useRef<Promise<void>>(Promise.resolve());

  /** Saves what changed, one save after another, so two never race over one note. */
  const save = useCallback((): Promise<void> => {
    if (!dirty.current || deleted.current) return chain.current;
    dirty.current = false;
    const draft = {
      title: latest.current.title,
      doc: docFromEditor(latest.current.editor),
      folderId: latest.current.folderId,
    };
    setStatus('saving');
    const previous = chain.current;
    const run = async (): Promise<void> => {
      await previous;
      try {
        const result = await saveNote(notebookDeps(), id, draft);
        if (result.kind === 'saved') {
          if (result.created) {
            analytics.emit('notebook.note_created', { inFolder: draft.folderId !== null });
          }
          setStatus('saved');
          void queryClient.invalidateQueries({ queryKey: NOTEBOOK_KEY });
        } else {
          setStatus(result.kind === 'too_long' ? 'too_long' : 'idle');
        }
      } catch {
        // Kept for the next try: the next keystroke or leaving the note saves again.
        dirty.current = true;
        setStatus('failed');
      }
    };
    chain.current = run();
    return chain.current;
  }, [id, queryClient]);

  // Autosave a moment after the last change (`C.notebook.autosaveDebounceMs`).
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return undefined;
    }
    dirty.current = true;
    const handle = setTimeout(() => void save(), C.notebook.autosaveDebounceMs);
    return () => clearTimeout(handle);
  }, [title, editor, folderId, save]);

  // Leaving the note saves what the timer had not.
  useEffect(() => () => void save(), [save]);

  /** Sends `next` to the field as runs. */
  const show = useCallback((next: EditorState) => {
    setShown((previous) => ({ state: next, edition: previous.edition + 1 }));
  }, []);

  const onChangeText = useCallback(
    (next: string) => {
      const before = latest.current.editor;
      const update = applyTextChange(before, next, selectionRef.current.start);
      latest.current = { ...latest.current, editor: update.state };
      setEditor(update.state);
      if (!fieldShowsEdit(before, next, update)) show(update.state);
      if (update.selection !== null) setCaretRequest(update.selection);
    },
    [show],
  );

  const onSelectionChange = useCallback((next: Selection) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  // A mark changes no text, so the field keeps its selection through the send.
  const onMark = useCallback(
    (mark: NoteMarkType) => {
      const before = latest.current.editor;
      const next = toggleMark(before, mark, selectionRef.current);
      latest.current = { ...latest.current, editor: next };
      setEditor(next);
      if (next.marks !== before.marks) show(next);
    },
    [show],
  );

  const onBullet = useCallback(() => {
    const update = toggleBullet(latest.current.editor, selectionRef.current);
    latest.current = { ...latest.current, editor: update.state };
    setEditor(update.state);
    show(update.state);
    setCaretRequest(update.selection);
  }, [show]);

  const onDelete = useCallback(async () => {
    deleted.current = true;
    await chain.current;
    if (await deleteNote(notebookDeps(), id)) analytics.emit('notebook.note_deleted', {});
    void queryClient.invalidateQueries({ queryKey: NOTEBOOK_KEY });
    onDeleted();
  }, [id, queryClient, onDeleted]);

  const statusKey = saveStatusKey(status);
  const folderName = folderNameOf(folders, folderId);

  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
      contentContainerStyle={{
        paddingHorizontal: layout.gutterMobile,
        paddingBottom: layout.sectionGap,
        gap: layout.sectionGap,
      }}
    >
      <Card>
        <Stack gap={4}>
          <Field
            value={title}
            onChangeText={setTitle}
            placeholder={t('notebook.titlePlaceholder')}
            accessibilityLabel={t('notebook.titleLabel')}
            maxLength={NOTE_LIMITS.titleChars}
            token="title-s"
            returnKeyType="next"
            testID="note-title"
          />
          <FormatToolbar
            active={activeMarks(editor, selection)}
            inList={inList(editor, selection)}
            disabled={!seed.bodyEditable}
            onMark={onMark}
            onBullet={onBullet}
          />
          {seed.bodyEditable ? null : (
            <Text token="body-s" color="text/secondary" testID="note-not-downloaded">
              {t('notebook.notDownloaded')}
            </Text>
          )}
          <RichTextInput
            state={editor}
            shown={shown}
            onChangeText={onChangeText}
            onSelectionChange={onSelectionChange}
            caretRequest={caretRequest}
            editable={seed.bodyEditable}
            placeholder={t('notebook.bodyPlaceholder')}
            accessibilityLabel={t('notebook.bodyLabel')}
            testID="note-body"
          />
          {statusKey !== null ? (
            <Text token="body-s" color="text/secondary" testID="note-status">
              {t(statusKey)}
            </Text>
          ) : null}
        </Stack>
      </Card>

      <Card>
        <Stack gap={3}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('notebook.folderLabel')}: ${folderName ?? t('notebook.folderNone')}`}
            accessibilityState={{ selected: picking }}
            onPress={() => setPicking((p) => !p)}
            haptic="buttonPress"
            testID="note-folder"
            style={{ minHeight: layout.minTouchTarget, justifyContent: 'center' }}
          >
            <HStack gap={3} align="center">
              <Text token="label-m" color="text/secondary">
                {t('notebook.folderLabel')}
              </Text>
              <View style={{ flex: 1 }}>
                <Text token="body-m" numberOfLines={1}>
                  {folderName ?? t('notebook.folderNone')}
                </Text>
              </View>
            </HStack>
          </Pressable>
          {picking ? (
            <FolderPicker
              folders={folders}
              selected={folderId}
              onPick={(next) => {
                setFolderId(next);
                setPicking(false);
              }}
            />
          ) : null}
        </Stack>
      </Card>

      {confirmDelete ? (
        <Card>
          <Stack gap={3}>
            <Text token="title-s">{t('notebook.deleteTitle')}</Text>
            <Text token="body-m">{t('notebook.deleteBody')}</Text>
            <HStack gap={3}>
              <Button
                variant="secondary"
                label={t('notebook.delete')}
                onPress={() => void onDelete()}
                testID="note-delete-confirm"
              />
              <Button
                variant="plain"
                label={t('notebook.cancel')}
                onPress={() => setConfirmDelete(false)}
              />
            </HStack>
          </Stack>
        </Card>
      ) : (
        <Button
          variant="plain"
          label={t('notebook.delete')}
          onPress={() => setConfirmDelete(true)}
          testID="note-delete"
        />
      )}
    </ScrollView>
  );
}

function FolderPicker({
  folders,
  selected,
  onPick,
}: {
  readonly folders: readonly LocalFolder[];
  readonly selected: string | null;
  readonly onPick: (id: string | null) => void;
}): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const options: readonly { readonly id: string | null; readonly name: string }[] = [
    { id: null, name: t('notebook.folderNone') },
    ...folders.map((f) => ({ id: f.id, name: f.name })),
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spaceAt(2) }}>
      {options.map((option) => {
        const on = option.id === selected;
        return (
          <Pressable
            key={option.id ?? 'none'}
            accessibilityRole="radio"
            accessibilityLabel={option.name}
            accessibilityState={{ checked: on }}
            onPress={() => onPick(option.id)}
            haptic="buttonPress"
            testID={`note-folder-${option.id ?? 'none'}`}
            style={{
              minHeight: layout.minTouchTarget,
              justifyContent: 'center',
              paddingHorizontal: spaceAt(4),
              borderRadius: radius.pill,
              backgroundColor: theme.colors[on ? 'brand/tint' : 'bg/surface-sunken'],
              borderWidth: 1,
              borderColor: theme.colors[on ? 'brand/fill' : 'border/hairline'],
            }}
          >
            <Text token="label-m" color={on ? 'brand/text' : 'text/primary'}>
              {option.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EditorSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={4}>
        <Skeleton width="70%" height={TITLE_LINE} borderRadius="sm" />
        <Skeleton width="100%" height={layout.minTouchTarget} borderRadius="md" />
        <TextSkeleton lineHeight={BODY_LINE} lines={4} gap={2} />
      </Stack>
    </Card>
  );
}
