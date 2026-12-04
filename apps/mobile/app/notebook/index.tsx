import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { C } from '@boro/learning-engine';
import { NOTE_LIMITS } from '@boro/schemas';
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
import { syncOutbox } from '../../src/offline/outboxSync';
import { Field } from '../../src/notebook/Field';
import {
  NOTEBOOK_FOLDERS_KEY,
  NOTEBOOK_KEY,
  NOTEBOOK_PULL_KEY,
  notebookDeps,
  notebookListKey,
  notebookRemote,
  notebookSearchKey,
  notebookStore,
} from '../../src/notebook/live';
import type { LocalFolder, LocalNoteSummary } from '../../src/notebook/store';
import { deleteFolder, pullNotebook, saveFolder, searchNotebook } from '../../src/notebook/sync';
import { headingOf, previewOf } from '../../src/notebook/view';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;
/** A row's preview stops after this many lines. */
const PREVIEW_LINES = 2;

/** The folder name field: closed, naming a new folder, or renaming one. */
type FolderEdit = null | { readonly id: string | null; readonly name: string };

/**
 * The Notebook (খাতা, `03 RV-7`, T-047b) — a detail screen (`04 §6.7`) entered from আমি
 * (P129). Offline-first (I2): it reads the device's copy, and catches up with the
 * server when it can (`notebook/sync.ts`). Folders across the top; the notes newest
 * first; the search box finds notes on the device, and on the server too when online.
 */
export default function NotebookScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [folder, setFolder] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [folderEdit, setFolderEdit] = useState<FolderEdit>(null);
  const [confirmFolderDelete, setConfirmFolderDelete] = useState(false);

  // Catch up with the server: send what is queued, then read what changed elsewhere.
  // A failure (offline, no database on the web) leaves the device's copy as it is.
  useQuery({
    queryKey: NOTEBOOK_PULL_KEY,
    queryFn: async () => {
      try {
        await syncOutbox();
        const result = await pullNotebook(notebookDeps(), notebookRemote());
        await queryClient.invalidateQueries({ queryKey: NOTEBOOK_KEY });
        return result;
      } catch {
        return null;
      }
    },
    retry: false,
  });

  const folders = useQuery({
    queryKey: NOTEBOOK_FOLDERS_KEY,
    queryFn: () => notebookStore.folders(),
    retry: false,
  });
  const list = useQuery({
    queryKey: notebookListKey(folder),
    queryFn: () => notebookStore.list(folder),
    retry: false,
  });
  const search = useQuery({
    queryKey: notebookSearchKey(q),
    queryFn: async () => {
      const outcome = await searchNotebook(notebookDeps(), notebookRemote(), q);
      analytics.emit('notebook.search_completed', {
        resultCount: outcome.rows.length,
        source: outcome.source,
      });
      return outcome;
    },
    enabled: q.length > 0,
    retry: false,
  });

  useEffect(() => {
    const handle = setTimeout(() => setQ(query.trim()), C.notebook.searchDebounceMs);
    return () => clearTimeout(handle);
  }, [query]);

  // Back from a note: show what was written there.
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: NOTEBOOK_KEY });
    }, [queryClient]),
  );

  const refresh = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: NOTEBOOK_KEY }),
    [queryClient],
  );

  const onSaveFolder = useCallback(async () => {
    if (folderEdit === null) return;
    const saved = await saveFolder(notebookDeps(), folderEdit.id, folderEdit.name);
    if (saved !== null && folderEdit.id === null) {
      analytics.emit('notebook.folder_created', {});
      setFolder(saved.id);
    }
    setFolderEdit(null);
    refresh();
  }, [folderEdit, refresh]);

  const onDeleteFolder = useCallback(async () => {
    if (folder === undefined) return;
    await deleteFolder(notebookDeps(), folder);
    setConfirmFolderDelete(false);
    setFolder(undefined);
    refresh();
  }, [folder, refresh]);

  const onOpen = useCallback(
    (id: string) => router.push(`/notebook/${encodeURIComponent(id)}`),
    [router],
  );
  const onNew = useCallback(() => {
    const id = notebookDeps().newId();
    const params = new URLSearchParams({ new: '1', ...(folder !== undefined ? { folder } : {}) });
    router.push(`/notebook/${encodeURIComponent(id)}?${params.toString()}`);
  }, [router, folder]);

  const renderItem = useCallback(
    ({ item }: { readonly item: LocalNoteSummary }) => <NoteRow row={item} onOpen={onOpen} />,
    [onOpen],
  );

  const searching = q.length > 0;
  const rows: readonly LocalNoteSummary[] = searching
    ? (search.data?.rows ?? [])
    : (list.data ?? []);
  const loading = searching ? search.isPending : list.isPending;
  const selected = folders.data?.find((f) => f.id === folder) ?? null;

  const header = (
    <Stack gap={4} style={{ paddingBottom: spaceAt(4) }}>
      <Field
        value={query}
        onChangeText={setQuery}
        placeholder={t('notebook.searchPlaceholder')}
        accessibilityLabel={t('notebook.searchLabel')}
        maxLength={NOTE_LIMITS.searchQueryChars}
        returnKeyType="search"
        testID="notebook-search"
      />
      {searching && search.data?.source === 'device' ? (
        <Text token="body-s" color="text/secondary" testID="notebook-search-offline">
          {t('notebook.searchOffline')}
        </Text>
      ) : null}
      {searching ? null : (
        <FolderBar
          folders={folders.data ?? []}
          selected={folder}
          onSelect={(id) => {
            setFolder(id);
            setFolderEdit(null);
            setConfirmFolderDelete(false);
          }}
          onNew={() => setFolderEdit({ id: null, name: '' })}
        />
      )}
      {folderEdit !== null ? (
        <Card>
          <Stack gap={3}>
            <Field
              value={folderEdit.name}
              onChangeText={(name) => setFolderEdit({ ...folderEdit, name })}
              placeholder={t('notebook.folderName')}
              accessibilityLabel={t('notebook.folderName')}
              maxLength={NOTE_LIMITS.folderNameChars}
              returnKeyType="done"
              onSubmitEditing={() => void onSaveFolder()}
              autoFocus
              testID="notebook-folder-name"
            />
            <HStack gap={3}>
              <Button
                label={t('notebook.folderSave')}
                onPress={() => void onSaveFolder()}
                disabled={folderEdit.name.trim().length === 0}
                testID="notebook-folder-save"
              />
              <Button
                variant="plain"
                label={t('notebook.cancel')}
                onPress={() => setFolderEdit(null)}
              />
            </HStack>
          </Stack>
        </Card>
      ) : null}
      {!searching && selected !== null && folderEdit === null ? (
        confirmFolderDelete ? (
          <Card>
            <Stack gap={3}>
              <Text token="body-m">{t('notebook.folderDeleteBody')}</Text>
              <HStack gap={3}>
                <Button
                  variant="secondary"
                  label={t('notebook.folderDelete')}
                  onPress={() => void onDeleteFolder()}
                  testID="notebook-folder-delete-confirm"
                />
                <Button
                  variant="plain"
                  label={t('notebook.cancel')}
                  onPress={() => setConfirmFolderDelete(false)}
                />
              </HStack>
            </Stack>
          </Card>
        ) : (
          <HStack gap={3}>
            <Button
              variant="plain"
              size="sm"
              label={t('notebook.folderRename')}
              onPress={() => setFolderEdit({ id: selected.id, name: selected.name })}
              testID="notebook-folder-rename"
            />
            <Button
              variant="plain"
              size="sm"
              label={t('notebook.folderDelete')}
              onPress={() => setConfirmFolderDelete(true)}
              testID="notebook-folder-delete"
            />
          </HStack>
        )
      ) : null}
      <Button
        variant="slab"
        size="lg"
        label={t('notebook.new')}
        onPress={onNew}
        testID="notebook-new"
      />
    </Stack>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('notebook.title')}
        backLabel={t('nav.back')}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/me');
        }}
        testID="notebook-nav"
      />
      <FlashList
        data={loading ? [] : rows}
        keyExtractor={rowKey}
        renderItem={renderItem}
        ItemSeparatorComponent={RowSeparator}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton />
          ) : (
            <Card>
              <Text token="body-m" testID="notebook-empty">
                {t(
                  searching
                    ? 'notebook.searchEmpty'
                    : folder !== undefined
                      ? 'notebook.folderEmpty'
                      : 'notebook.empty',
                )}
              </Text>
            </Card>
          )
        }
        keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
        contentContainerStyle={{
          paddingHorizontal: layout.gutterMobile,
          paddingTop: spaceAt(2),
          paddingBottom: layout.sectionGap,
        }}
      />
    </View>
  );
}

function rowKey(row: LocalNoteSummary): string {
  return row.id;
}

function FolderBar({
  folders,
  selected,
  onSelect,
  onNew,
}: {
  readonly folders: readonly LocalFolder[];
  readonly selected: string | undefined;
  readonly onSelect: (id: string | undefined) => void;
  readonly onNew: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
      contentContainerStyle={{ gap: spaceAt(2) }}
    >
      <FolderChip
        label={t('notebook.folderAll')}
        on={selected === undefined}
        onPress={() => onSelect(undefined)}
        testID="notebook-folder-all"
      />
      {folders.map((f) => (
        <FolderChip
          key={f.id}
          label={f.name}
          on={selected === f.id}
          onPress={() => onSelect(f.id)}
          testID={`notebook-folder-${f.id}`}
        />
      ))}
      <FolderChip
        label={`+ ${t('notebook.folderNew')}`}
        on={false}
        onPress={onNew}
        testID="notebook-folder-new"
      />
    </ScrollView>
  );
}

function FolderChip({
  label,
  on,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly on: boolean;
  readonly onPress: () => void;
  readonly testID: string;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      haptic="buttonPress"
      testID={testID}
      style={{
        minHeight: layout.minTouchTarget,
        justifyContent: 'center',
        paddingHorizontal: spaceAt(4),
        borderRadius: radius.pill,
        backgroundColor: theme.colors[on ? 'brand/tint' : 'bg/surface'],
        borderWidth: 1,
        borderColor: theme.colors[on ? 'brand/fill' : 'border/hairline'],
      }}
    >
      <Text token="label-m" color={on ? 'brand/text' : 'text/primary'}>
        {label}
      </Text>
    </Pressable>
  );
}

function NoteRow({
  row,
  onOpen,
}: {
  readonly row: LocalNoteSummary;
  readonly onOpen: (id: string) => void;
}): React.ReactElement {
  const { t } = useLocale();
  const heading = headingOf(row);
  const preview = previewOf(row.bodyPlain);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={heading ?? (preview.length > 0 ? preview : t('notebook.untitled'))}
      onPress={() => onOpen(row.id)}
      haptic="buttonPress"
      testID={`notebook-note-${row.id}`}
    >
      <Card>
        <Stack gap={2}>
          <Text
            token="title-s"
            color={heading === null ? 'text/secondary' : 'text/primary'}
            numberOfLines={1}
          >
            {heading ?? t('notebook.untitled')}
          </Text>
          {preview.length > 0 ? (
            <Text token="body-s" color="text/secondary" numberOfLines={PREVIEW_LINES}>
              {preview}
            </Text>
          ) : null}
        </Stack>
      </Card>
    </Pressable>
  );
}

function RowSeparator(): React.ReactElement {
  return <Box style={{ height: spaceAt(3) }} />;
}

function ListSkeleton(): React.ReactElement {
  return (
    <Stack gap={3}>
      {[0, 1, 2].map((i) => (
        <Card key={i}>
          <Stack gap={2}>
            <Skeleton width="60%" height={TITLE_LINE} borderRadius="sm" />
            <TextSkeleton lineHeight={BODY_LINE} lines={PREVIEW_LINES} gap={2} />
          </Stack>
        </Card>
      ))}
    </Stack>
  );
}
