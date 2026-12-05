import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Navigate } from '@tanstack/react-router';
import { fontFace, fontFamily, layout, radius, textStyle } from '@boro/tokens';
import type { AuditEntry } from '@boro/schemas';
import { Button, HStack, Stack, Text, spaceAt, useTheme } from '@boro/ui';
import { AdminApiError } from './api';
import {
  auditListKey,
  auditPageQuery,
  auditShortId,
  auditSearch,
  fetchAudit,
  formatAuditEntity,
  formatAuditJson,
  formatAuditTime,
  type AuditIdField,
  type AuditSearchInput,
} from './audit';
import { copy } from './copy';
import { ErrorRetry, HeaderText, PageHeader, ShortId, useControlStyle, useTableStyles } from './ui';

const EMPTY_DRAFT: AuditSearchInput = {
  actorId: '',
  action: '',
  entityType: '',
  entityId: '',
};

/** Time, action, actor, entity, IP — plus the expand control, which has no header. */
const COLUMN_HEADERS = [
  copy.auditTime,
  copy.auditAction,
  copy.auditActorId,
  copy.auditEntity,
  copy.auditIp,
] as const;

/** A filter field's narrowest before the row wraps: four fit across the admin column. */
const FILTER_MIN_WIDTH = layout.contentMaxWidth / 4;

type FieldErrors = Partial<Record<AuditIdField, string>>;

/**
 * Audit log viewer (`20 §5.3` screen 5, AQ21). Read-only: filters, a newest-first
 * table, before/after on an expanded row, and a next page when the API sends one.
 */
export function AuditPage(): ReactNode {
  const [draft, setDraft] = useState<AuditSearchInput>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [applied, setApplied] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useInfiniteQuery({
    queryKey: auditListKey(applied),
    // The API is newest-first (AQ21). Pages are appended in arrival order, never re-sorted.
    queryFn: ({ pageParam }) => fetchAudit(auditPageQuery(applied, pageParam)),
    initialPageParam: undefined as string | undefined,
    // `null` would be a page param. Only `undefined` means there is no next page.
    getNextPageParam: (last) =>
      last.nextCursor === null || last.nextCursor.length === 0 ? undefined : last.nextCursor,
    retry: false,
  });

  const entries = list.data?.pages.flatMap((page) => page.data) ?? [];

  function change(field: keyof AuditSearchInput, value: string): void {
    setDraft((current) => ({ ...current, [field]: value }));
    if (field === 'actorId' || field === 'entityId') {
      setErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  function apply(): void {
    const result = auditSearch(draft);
    if (!result.ok) {
      setErrors({
        ...(result.fields.includes('actorId') ? { actorId: copy.auditInvalidId } : {}),
        ...(result.fields.includes('entityId') ? { entityId: copy.auditInvalidId } : {}),
      });
      return;
    }
    setErrors({});
    setOpenId(null);
    setApplied(result.query);
  }

  function clear(): void {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setOpenId(null);
    setApplied('');
  }

  return (
    <Stack gap={5}>
      <PageHeader title={copy.auditTitle} description={copy.screenAbout.audit} />
      <AuditFilters
        draft={draft}
        errors={errors}
        onChange={change}
        onApply={apply}
        onClear={clear}
      />
      <AuditResults
        pending={list.isPending}
        failed={list.isError}
        error={list.error}
        entries={entries}
        hasNextPage={list.hasNextPage}
        fetchingNext={list.isFetchingNextPage}
        openId={openId}
        onToggle={(id) => setOpenId((current) => (current === id ? null : id))}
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

function AuditFilters({
  draft,
  errors,
  onChange,
  onApply,
  onClear,
}: {
  readonly draft: AuditSearchInput;
  readonly errors: FieldErrors;
  readonly onChange: (field: keyof AuditSearchInput, value: string) => void;
  readonly onApply: () => void;
  readonly onClear: () => void;
}): ReactNode {
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onApply();
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap={3}>
        <HStack gap={3} align="flex-start" wrap style={{ width: '100%' }}>
          <FilterField
            id="audit-actor"
            label={copy.auditActorId}
            value={draft.actorId}
            error={errors.actorId}
            onChange={(value) => onChange('actorId', value)}
          />
          <FilterField
            id="audit-action"
            label={copy.auditAction}
            value={draft.action}
            onChange={(value) => onChange('action', value)}
          />
          <FilterField
            id="audit-entity-type"
            label={copy.auditEntityType}
            value={draft.entityType}
            onChange={(value) => onChange('entityType', value)}
          />
          <FilterField
            id="audit-entity-id"
            label={copy.auditEntityId}
            value={draft.entityId}
            error={errors.entityId}
            onChange={(value) => onChange('entityId', value)}
          />
        </HStack>
        <HStack gap={3}>
          <Button label={copy.auditApply} onPress={onApply} />
          <Button label={copy.auditClear} variant="secondary" onPress={onClear} />
        </HStack>
      </Stack>
    </form>
  );
}

function FilterField({
  id,
  label,
  value,
  error,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly error?: string;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const control = useControlStyle();
  return (
    <Stack gap={2} grow style={{ flexBasis: 0, minWidth: FILTER_MIN_WIDTH }}>
      <label htmlFor={id}>
        <Text token="label-m" color="text/secondary">
          {label}
        </Text>
      </label>
      <input
        id={id}
        value={value}
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error !== undefined}
        onChange={(event) => onChange(event.target.value)}
        style={control}
      />
      {error !== undefined ? (
        <Text token="body-s" color="danger/text">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}

function AuditResults({
  pending,
  failed,
  error,
  entries,
  hasNextPage,
  fetchingNext,
  openId,
  onToggle,
  onRetry,
  onLoadMore,
}: {
  readonly pending: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly entries: readonly AuditEntry[];
  readonly hasNextPage: boolean;
  readonly fetchingNext: boolean;
  readonly openId: string | null;
  readonly onToggle: (id: string) => void;
  readonly onRetry: () => void;
  readonly onLoadMore: () => void;
}): ReactNode {
  // The shell sends a 401 from `GET /me` to `/login`. This query can 401 on its
  // own if the session dies after the shell has already loaded.
  if (failed && error instanceof AdminApiError && error.status === 401) {
    return <Navigate to="/login" replace />;
  }
  if (pending) return <Text token="body-m">{copy.loading}</Text>;
  if (failed && error instanceof AdminApiError && error.status === 403) {
    return <Text token="body-m">{copy.auditForbidden}</Text>;
  }
  if (failed && entries.length === 0) return <ErrorRetry onRetry={onRetry} />;

  return (
    <Stack gap={4}>
      {entries.length === 0 ? (
        <Text token="body-m">{copy.auditEmpty}</Text>
      ) : (
        <AuditTable entries={entries} openId={openId} onToggle={onToggle} />
      )}
      {failed ? <ErrorRetry onRetry={onRetry} /> : null}
      {hasNextPage && !failed ? (
        <HStack>
          <Button
            label={copy.auditLoadMore}
            variant="secondary"
            disabled={fetchingNext}
            onPress={onLoadMore}
          />
        </HStack>
      ) : null}
    </Stack>
  );
}

function AuditTable({
  entries,
  openId,
  onToggle,
}: {
  readonly entries: readonly AuditEntry[];
  readonly openId: string | null;
  readonly onToggle: (id: string) => void;
}): ReactNode {
  const { frame, table, head, cell } = useTableStyles();
  return (
    <div style={frame}>
      <table aria-label={copy.auditTitle} style={table}>
        <thead>
          <tr>
            {COLUMN_HEADERS.map((header) => (
              <th key={header} scope="col" style={head}>
                <HeaderText>{header}</HeaderText>
              </th>
            ))}
            <th scope="col" style={head} />
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <AuditRows
              key={entry.id}
              entry={entry}
              open={openId === entry.id}
              cell={cell}
              onToggle={onToggle}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AuditRows({
  entry,
  open,
  cell,
  onToggle,
}: {
  readonly entry: AuditEntry;
  readonly open: boolean;
  readonly cell: CSSProperties;
  readonly onToggle: (id: string) => void;
}): ReactNode {
  const full = formatAuditEntity(entry.entityType, entry.entityId);
  return (
    <>
      <tr>
        <td style={cell}>
          <Text token="body-m">{formatAuditTime(entry.at)}</Text>
        </td>
        <td style={cell}>
          <Text token="body-m">{entry.action}</Text>
        </td>
        <td style={cell}>
          {entry.actorId === null ? (
            <Text token="body-m">{copy.auditNone}</Text>
          ) : (
            <ShortId id={entry.actorId} shown={auditShortId(entry.actorId)} />
          )}
        </td>
        <td style={cell}>
          <span title={full ?? undefined}>
            <Text token="body-m">
              {formatAuditEntity(
                entry.entityType,
                entry.entityId === null ? null : auditShortId(entry.entityId),
              ) ?? copy.auditNone}
            </Text>
          </span>
        </td>
        <td style={cell}>
          <Text token="body-m">{entry.ip ?? copy.auditNone}</Text>
        </td>
        <td style={cell}>
          <Button
            label={open ? copy.auditCollapse : copy.auditExpand}
            variant="plain"
            size="sm"
            onPress={() => onToggle(entry.id)}
          />
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={COLUMN_HEADERS.length + 1} style={{ ...cell, whiteSpace: 'normal' }}>
            <Stack gap={3}>
              {/* The ids the row shortens, whole, so they can be copied. */}
              <FullId label={copy.auditActorId} value={entry.actorId} />
              <FullId label={copy.auditEntityId} value={entry.entityId} />
              <HStack gap={4} align="stretch">
                <JsonSide label={copy.auditBefore} value={entry.before} />
                <JsonSide label={copy.auditAfter} value={entry.after} />
              </HStack>
            </Stack>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function FullId({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string | null;
}): ReactNode {
  if (value === null) return null;
  return (
    <HStack gap={3} wrap align="center">
      <Text token="label-m" color="text/secondary">
        {label}
      </Text>
      <Text token="body-m">{value}</Text>
    </HStack>
  );
}

function JsonSide({
  label,
  value,
}: {
  readonly label: string;
  readonly value: unknown;
}): ReactNode {
  const theme = useTheme();
  const face = textStyle('body-s');
  const text = formatAuditJson(value);
  return (
    <Stack gap={2} grow style={{ flexBasis: 0, minWidth: 0 }}>
      <Text token="label-m" color="text/secondary">
        {label}
      </Text>
      <pre
        style={{
          margin: 0,
          whiteSpace: 'pre-wrap',
          overflowX: 'auto',
          color: theme.colors['text/primary'],
          backgroundColor: theme.colors['bg/surface-sunken'],
          borderColor: theme.colors['border/hairline'],
          borderWidth: 1,
          borderStyle: 'solid',
          borderRadius: radius.md,
          padding: spaceAt(3),
          // The registered mono face, not a family plus a weight: a weight on top
          // of a face name synthesises a fake bold (`fontFaces.ts`).
          // The mono face is not bundled (`fonts.ts`), so the browser's monospace
          // stands in rather than the default serif.
          fontFamily: `${fontFace(fontFamily.mono, 400)}, monospace`,
          fontSize: face.fontSize,
          lineHeight: `${face.lineHeight}px`,
          letterSpacing: face.letterSpacing,
        }}
      >
        {text ?? copy.auditNone}
      </pre>
    </Stack>
  );
}
