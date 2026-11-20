import { useState, type CSSProperties, type ReactNode } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Navigate } from '@tanstack/react-router';
import type { ContentQualityItem } from '@boro/schemas';
import { Button, HStack, Stack, Text, spaceAt, useTheme } from '@boro/ui';
import { AdminApiError } from './api';
import { copy } from './copy';
import {
  QUALITY_FILTERS,
  QUALITY_FLAGS,
  fetchQuality,
  formatCorrectPercent,
  formatDiscrimination,
  formatMedianSeconds,
  qualityEmptyMessage,
  qualityFilterLabel,
  qualityFlagLabel,
  qualityListKey,
  qualityListQuery,
  qualityRuleLine,
  shortId,
  type QualityFlagFilter,
} from './quality';

const COLUMN_HEADERS = [
  copy.qualityExercise,
  copy.qualityType,
  copy.qualityLesson,
  copy.qualityAttempts,
  copy.qualityCorrect,
  copy.qualityMedian,
  copy.qualityDiscrimination,
  copy.qualityFlags,
] as const;

/**
 * Content quality dashboard (`20 §5.3` screen 2). Read-only: filter chips, the
 * rule each flag uses, and a most-attempted-first table. The API's order is
 * kept. Nothing on this screen edits an exercise.
 */
export function QualityPage(): ReactNode {
  // TODO(spec): the brief doesn't say which chip is selected on arrival. All
  // is the unfiltered list, and the first chip it names.
  const [flag, setFlag] = useState<QualityFlagFilter>('all');
  const filters = qualityListQuery({ flag });

  const list = useInfiniteQuery({
    queryKey: qualityListKey(filters),
    queryFn: ({ pageParam }) => fetchQuality(qualityListQuery({ flag, cursor: pageParam })),
    initialPageParam: undefined as string | undefined,
    // `null` would be a page param. Only `undefined` means there is no next page.
    getNextPageParam: (last) =>
      last.nextCursor === null || last.nextCursor.length === 0 ? undefined : last.nextCursor,
    retry: false,
  });

  const entries = list.data?.pages.flatMap((page) => page.data) ?? [];

  function onFlag(next: QualityFlagFilter): void {
    if (next === flag) return;
    setFlag(next);
  }

  return (
    <Stack gap={4}>
      <Text token="title-l" accessibilityRole="header">
        {copy.qualityTitle}
      </Text>
      <FlagChips flag={flag} onChange={onFlag} />
      <RuleLines />
      <QualityResults
        pending={list.isPending}
        failed={list.isError}
        error={list.error}
        entries={entries}
        hasNextPage={list.hasNextPage}
        fetchingNext={list.isFetchingNextPage}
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

function FlagChips({
  flag,
  onChange,
}: {
  readonly flag: QualityFlagFilter;
  readonly onChange: (flag: QualityFlagFilter) => void;
}): ReactNode {
  return (
    <nav aria-label={copy.qualityTitle}>
      <HStack gap={2} wrap>
        {QUALITY_FILTERS.map((filter) => (
          <Button
            key={filter}
            label={qualityFilterLabel(filter)}
            size="sm"
            variant={filter === flag ? 'primary' : 'secondary'}
            onPress={() => onChange(filter)}
          />
        ))}
      </HStack>
    </nav>
  );
}

function RuleLines(): ReactNode {
  return (
    <Stack gap={1}>
      {QUALITY_FLAGS.map((flag) => (
        <Text key={flag} token="body-s" color="text/secondary">
          {qualityRuleLine(flag)}
        </Text>
      ))}
    </Stack>
  );
}

function QualityResults({
  pending,
  failed,
  error,
  entries,
  hasNextPage,
  fetchingNext,
  onRetry,
  onLoadMore,
}: {
  readonly pending: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly entries: readonly ContentQualityItem[];
  readonly hasNextPage: boolean;
  readonly fetchingNext: boolean;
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
    return <Text token="body-m">{copy.qualityForbidden}</Text>;
  }
  if (failed && entries.length === 0) return <ErrorRetry onRetry={onRetry} />;

  return (
    <Stack gap={4}>
      {entries.length === 0 ? (
        <Text token="body-m">{qualityEmptyMessage()}</Text>
      ) : (
        <QualityTable entries={entries} />
      )}
      {failed ? <ErrorRetry onRetry={onRetry} /> : null}
      {hasNextPage && !failed ? (
        <Button
          label={copy.qualityLoadMore}
          variant="secondary"
          disabled={fetchingNext}
          onPress={onLoadMore}
        />
      ) : null}
    </Stack>
  );
}

function ErrorRetry({ onRetry }: { readonly onRetry: () => void }): ReactNode {
  return (
    <Stack gap={3}>
      <Text token="body-m">{copy.unexpected}</Text>
      <Button label={copy.retry} variant="secondary" onPress={onRetry} />
    </Stack>
  );
}

function useCellStyle(): CSSProperties {
  const theme = useTheme();
  return {
    textAlign: 'left',
    verticalAlign: 'middle',
    padding: spaceAt(3),
    borderBottom: `1px solid ${theme.colors['border/hairline']}`,
    whiteSpace: 'nowrap',
  };
}

function QualityTable({ entries }: { readonly entries: readonly ContentQualityItem[] }): ReactNode {
  const cell = useCellStyle();
  return (
    <div style={{ overflowX: 'auto', width: '100%' }}>
      <table
        aria-label={copy.qualityTitle}
        style={{ borderCollapse: 'collapse', width: 'max-content', minWidth: '100%' }}
      >
        <thead>
          <tr>
            {COLUMN_HEADERS.map((header) => (
              <th key={header} scope="col" style={cell}>
                <Text token="label-m" color="text/secondary">
                  {header}
                </Text>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((item) => (
            <QualityRow key={item.exerciseId} item={item} cell={cell} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function QualityRow({
  item,
  cell,
}: {
  readonly item: ContentQualityItem;
  readonly cell: CSSProperties;
}): ReactNode {
  return (
    <tr>
      <IdCell id={item.exerciseId} cell={cell} />
      <td style={cell}>
        <Text token="body-m">{item.type}</Text>
      </td>
      {item.lessonId === null ? (
        <td style={cell}>
          <Text token="body-m">{copy.qualityNone}</Text>
        </td>
      ) : (
        <IdCell id={item.lessonId} cell={cell} />
      )}
      <td style={cell}>
        <Text token="body-m">{item.attempts}</Text>
      </td>
      <NumberCell value={formatCorrectPercent(item.correctRate)} cell={cell} />
      <NumberCell value={formatMedianSeconds(item.medianElapsedMs)} cell={cell} />
      <NumberCell value={formatDiscrimination(item.irtDiscrimination)} cell={cell} />
      <td style={cell}>
        <FlagLabels flags={item.flags} />
      </td>
    </tr>
  );
}

function IdCell({ id, cell }: { readonly id: string; readonly cell: CSSProperties }): ReactNode {
  return (
    <td style={cell}>
      <span title={id}>
        <Text token="body-m">{shortId(id)}</Text>
      </span>
    </td>
  );
}

function NumberCell({
  value,
  cell,
}: {
  readonly value: string | null;
  readonly cell: CSSProperties;
}): ReactNode {
  return (
    <td style={cell}>
      <Text token="body-m">{value ?? copy.qualityNone}</Text>
    </td>
  );
}

function FlagLabels({ flags }: { readonly flags: ContentQualityItem['flags'] }): ReactNode {
  // TODO(spec): the brief doesn't say what an item with no flags shows. A dash,
  // same as the other empty cells, so the column is never blank.
  if (flags.length === 0) return <Text token="body-m">{copy.qualityNone}</Text>;
  return (
    <HStack gap={2} wrap>
      {flags.map((flag, index) => (
        <Text key={`${flag}-${index}`} token="label-s">
          {qualityFlagLabel(flag)}
        </Text>
      ))}
    </HStack>
  );
}
