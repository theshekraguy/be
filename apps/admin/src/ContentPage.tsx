import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { layout } from '@boro/tokens';
import type {
  AdminContentItem,
  AdminContentKind,
  AdminContentListResponse,
  AdminContentStatus,
} from '@boro/schemas';
import { Button, HStack, Stack, Text } from '@boro/ui';
import { AdminApiError } from './api';
import {
  CONTENT_KINDS,
  CONTENT_SEARCH_MAX,
  CONTENT_STATUS_FILTERS,
  applyContentStatus,
  contentListKey,
  contentListQuery,
  contentMoveLines,
  contentMoveMessage,
  contentMoveNeedsConfirm,
  fetchContentList,
  formatContentUpdated,
  isContentStatusFilter,
  movesForStatus,
  patchContentStatus,
  type ContentStatusFilter,
} from './content';
import { copy } from './copy';
import {
  ErrorRetry,
  HeaderText,
  PageHeader,
  ProblemBox,
  useControlStyle,
  useTableStyles,
} from './ui';

/** A refused move, on its row: the message, and anything to fix one per line. */
interface RowMessage {
  readonly text: string;
  readonly lines: readonly string[];
}

type RowMessages = Readonly<Record<string, RowMessage>>;

/** A filter's narrowest before the row wraps. */
const CONTROL_MIN_WIDTH = layout.contentMaxWidth / 4;

/**
 * The move column: room for two buttons side by side and a refusal's list under
 * them, so a long gap list wraps instead of widening the table.
 */
const ACTIONS_WIDTH = layout.contentMaxWidth / 2;

/** Label, status, updated — plus the move buttons, which have no header. */
const COLUMN_HEADERS = [copy.contentLabel, copy.contentStatus, copy.contentUpdated] as const;

/**
 * Content status and publish (`20 §5.3` screen 4, AQ22, AQ23). One kind at a
 * time, newest change first as the API returns it. A move sends the status on
 * screen as `from`. The server decides whether this role may make it.
 */
export function ContentPage(): ReactNode {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // TODO(spec): the brief doesn't say which tab is selected on arrival. Units is
  // the first one it names.
  const [kind, setKind] = useState<AdminContentKind>('unit');
  const [status, setStatus] = useState<ContentStatusFilter>('all');
  const [q, setQ] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [messages, setMessages] = useState<RowMessages>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);

  // TODO(spec): the brief doesn't say whether the status filter and the search
  // survive a tab change. They do — only the kind changes.
  const filters = contentListQuery({ kind, status, q });
  const list = useInfiniteQuery({
    queryKey: contentListKey(filters),
    queryFn: ({ pageParam }) =>
      fetchContentList(contentListQuery({ kind, status, q, cursor: pageParam })),
    initialPageParam: undefined as string | undefined,
    // `null` would be a page param. Only `undefined` means there is no next page.
    getNextPageParam: (last) =>
      last.nextCursor === null || last.nextCursor.length === 0 ? undefined : last.nextCursor,
    retry: false,
  });

  const entries = list.data?.pages.flatMap((page) => page.data) ?? [];

  function clearRowState(): void {
    setConfirmId(null);
    setMessages((current) => (Object.keys(current).length === 0 ? current : {}));
  }

  function onKind(next: AdminContentKind): void {
    if (next === kind) return;
    setKind(next);
    clearRowState();
  }

  function onStatus(next: ContentStatusFilter): void {
    if (next === status) return;
    setStatus(next);
    clearRowState();
  }

  function onQuery(next: string): void {
    setQ(next);
    // TODO(spec): the brief doesn't say when a search is sent. The trimmed text
    // is the query, so the box needs no extra button.
    if (contentListQuery({ kind, status, q: next }) !== filters) clearRowState();
  }

  function onMove(item: AdminContentItem, to: AdminContentStatus): void {
    if (contentMoveNeedsConfirm(item.status, to)) {
      setConfirmId(item.id);
      setMessages((current) => omitMessage(current, item.id));
      return;
    }
    void send(item, to);
  }

  function onConfirm(item: AdminContentItem): void {
    if (!contentMoveNeedsConfirm(item.status, 'live')) return;
    void send(item, 'live');
  }

  async function send(item: AdminContentItem, to: AdminContentStatus): Promise<void> {
    if (pendingRef.current !== null) return;
    pendingRef.current = item.id;
    setPendingId(item.id);
    setMessages((current) => omitMessage(current, item.id));
    const key = contentListKey(filters);
    try {
      const result = await patchContentStatus(item.kind, item.id, { from: item.status, to });
      queryClient.setQueryData<InfiniteData<AdminContentListResponse>>(key, (current) => {
        if (current === undefined) return current;
        return {
          pageParams: current.pageParams,
          pages: applyContentStatus(current.pages, item.id, result.status),
        };
      });
    } catch (err: unknown) {
      // The shell's 401 check has already passed. A later 401 means the session died.
      if (err instanceof AdminApiError && err.status === 401) {
        await navigate({ to: '/login', replace: true });
        return;
      }
      setMessages((current) => ({
        ...current,
        [item.id]: { text: contentMoveMessage(err), lines: contentMoveLines(err) },
      }));
      if (err instanceof AdminApiError && err.status === 409) await list.refetch();
    } finally {
      pendingRef.current = null;
      setPendingId((current) => (current === item.id ? null : current));
      setConfirmId((current) => (current === item.id ? null : current));
    }
  }

  return (
    <Stack gap={5}>
      <PageHeader title={copy.contentTitle} description={copy.screenAbout.content} />
      <KindTabs kind={kind} onChange={onKind} />
      <ContentFilters status={status} q={q} onStatus={onStatus} onQuery={onQuery} />
      <ContentResults
        pending={list.isPending}
        failed={list.isError}
        error={list.error}
        entries={entries}
        hasNextPage={list.hasNextPage}
        fetchingNext={list.isFetchingNextPage}
        messages={messages}
        confirmId={confirmId}
        busy={pendingId !== null}
        onMove={onMove}
        onConfirm={onConfirm}
        onCancel={() => setConfirmId(null)}
        onRetry={() => {
          void list.refetch();
        }}
        onLoadMore={() => {
          void list.fetchNextPage();
        }}
      />
    </Stack>
  );
}

function KindTabs({
  kind,
  onChange,
}: {
  readonly kind: AdminContentKind;
  readonly onChange: (kind: AdminContentKind) => void;
}): ReactNode {
  return (
    <nav aria-label={copy.contentTitle}>
      <HStack gap={2}>
        {CONTENT_KINDS.map((item) => (
          <Button
            key={item}
            label={copy.contentKind[item]}
            size="sm"
            variant={item === kind ? 'primary' : 'secondary'}
            onPress={() => onChange(item)}
          />
        ))}
      </HStack>
    </nav>
  );
}

function ContentFilters({
  status,
  q,
  onStatus,
  onQuery,
}: {
  readonly status: ContentStatusFilter;
  readonly q: string;
  readonly onStatus: (status: ContentStatusFilter) => void;
  readonly onQuery: (q: string) => void;
}): ReactNode {
  const control = useControlStyle();

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <HStack gap={3} align="flex-start" wrap style={{ width: '100%' }}>
        <LabeledControl id="content-status" label={copy.contentStatus}>
          <select
            id="content-status"
            value={status}
            onChange={(event) => {
              const value = event.target.value;
              if (isContentStatusFilter(value)) onStatus(value);
            }}
            style={control}
          >
            {CONTENT_STATUS_FILTERS.map((filter) => (
              <option key={filter} value={filter}>
                {filter === 'all' ? copy.contentStatusAll : filter}
              </option>
            ))}
          </select>
        </LabeledControl>
        <LabeledControl id="content-q" label={copy.contentSearch}>
          <input
            id="content-q"
            value={q}
            type="text"
            maxLength={CONTENT_SEARCH_MAX}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => onQuery(event.target.value)}
            style={control}
          />
        </LabeledControl>
      </HStack>
    </form>
  );
}

function LabeledControl({
  id,
  label,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Stack gap={2} grow style={{ flexBasis: 0, minWidth: CONTROL_MIN_WIDTH }}>
      <label htmlFor={id}>
        <Text token="label-m" color="text/secondary">
          {label}
        </Text>
      </label>
      {children}
    </Stack>
  );
}

function ContentResults({
  pending,
  failed,
  error,
  entries,
  hasNextPage,
  fetchingNext,
  messages,
  confirmId,
  busy,
  onMove,
  onConfirm,
  onCancel,
  onRetry,
  onLoadMore,
}: {
  readonly pending: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly entries: readonly AdminContentItem[];
  readonly hasNextPage: boolean;
  readonly fetchingNext: boolean;
  readonly messages: RowMessages;
  readonly confirmId: string | null;
  readonly busy: boolean;
  readonly onMove: (item: AdminContentItem, to: AdminContentStatus) => void;
  readonly onConfirm: (item: AdminContentItem) => void;
  readonly onCancel: () => void;
  readonly onRetry: () => void;
  readonly onLoadMore: () => void;
}): ReactNode {
  // The shell sends a 401 from `GET /me` to `/login`. This query can 401 on its
  // own if the session dies after the shell has already loaded.
  if (failed && error instanceof AdminApiError && error.status === 401) {
    return <Navigate to="/login" replace />;
  }
  if (pending) return <Text token="body-m">{copy.loading}</Text>;
  if (failed && entries.length === 0) return <ErrorRetry onRetry={onRetry} />;

  return (
    <Stack gap={4}>
      {entries.length === 0 ? (
        <Text token="body-m">{copy.contentEmpty}</Text>
      ) : (
        <ContentTable
          entries={entries}
          messages={messages}
          confirmId={confirmId}
          busy={busy}
          onMove={onMove}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      )}
      {failed ? <ErrorRetry onRetry={onRetry} /> : null}
      {hasNextPage && !failed ? (
        <HStack>
          <Button
            label={copy.contentLoadMore}
            variant="secondary"
            disabled={fetchingNext}
            onPress={onLoadMore}
          />
        </HStack>
      ) : null}
    </Stack>
  );
}

function ContentTable({
  entries,
  messages,
  confirmId,
  busy,
  onMove,
  onConfirm,
  onCancel,
}: {
  readonly entries: readonly AdminContentItem[];
  readonly messages: RowMessages;
  readonly confirmId: string | null;
  readonly busy: boolean;
  readonly onMove: (item: AdminContentItem, to: AdminContentStatus) => void;
  readonly onConfirm: (item: AdminContentItem) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const { frame, table, head, cell } = useTableStyles();
  return (
    <div style={frame}>
      <table aria-label={copy.contentTitle} style={table}>
        <thead>
          <tr>
            {COLUMN_HEADERS.map((header) => (
              <th key={header} scope="col" style={head}>
                <HeaderText>{header}</HeaderText>
              </th>
            ))}
            {/* The move buttons name themselves, so this column has no header. */}
            <th scope="col" style={head} />
          </tr>
        </thead>
        <tbody>
          {entries.map((item) => (
            <ContentRow
              key={item.id}
              item={item}
              message={messages[item.id]}
              confirming={confirmId === item.id && contentMoveNeedsConfirm(item.status, 'live')}
              busy={busy}
              cell={cell}
              onMove={onMove}
              onConfirm={onConfirm}
              onCancel={onCancel}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ContentRow({
  item,
  message,
  confirming,
  busy,
  cell,
  onMove,
  onConfirm,
  onCancel,
}: {
  readonly item: AdminContentItem;
  readonly message: RowMessage | undefined;
  readonly confirming: boolean;
  readonly busy: boolean;
  readonly cell: CSSProperties;
  readonly onMove: (item: AdminContentItem, to: AdminContentStatus) => void;
  readonly onConfirm: (item: AdminContentItem) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const moves = movesForStatus(item.status);
  return (
    <tr>
      <td style={cell}>
        <Text token="body-m">{item.label}</Text>
      </td>
      <td style={cell}>
        <Text token="body-m">{item.status}</Text>
      </td>
      <td style={cell}>
        <Text token="body-m">{formatContentUpdated(item.updatedAt)}</Text>
      </td>
      <td style={{ ...cell, whiteSpace: 'normal', width: ACTIONS_WIDTH }}>
        <Stack gap={2}>
          {confirming ? (
            <Stack gap={2}>
              <Text token="body-m">{copy.contentConfirm}</Text>
              <HStack gap={2} wrap>
                <Button
                  label={copy.contentConfirmDo}
                  size="sm"
                  disabled={busy}
                  onPress={() => onConfirm(item)}
                />
                <Button
                  label={copy.contentConfirmCancel}
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onPress={onCancel}
                />
              </HStack>
            </Stack>
          ) : (
            <HStack gap={2} wrap>
              {moves.map((move) => (
                <Button
                  key={`${move.from}->${move.to}`}
                  label={move.label}
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onPress={() => onMove(item, move.to)}
                />
              ))}
            </HStack>
          )}
          {message !== undefined ? (
            <ProblemBox message={message.text} lines={message.lines} />
          ) : null}
        </Stack>
      </td>
    </tr>
  );
}

function omitMessage(current: RowMessages, id: string): RowMessages {
  if (current[id] === undefined) return current;
  const next = { ...current };
  delete next[id];
  return next;
}
