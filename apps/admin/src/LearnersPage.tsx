import {
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from '@tanstack/react-router';
import { layout, radius, textStyle } from '@boro/tokens';
import type { LearnerDetail, LearnerSearchHit } from '@boro/schemas';
import { Button, Card, HStack, Stack, Text, spaceAt, useTheme } from '@boro/ui';
import { AdminApiError } from './api';
import { copy } from './copy';
import {
  fetchLearner,
  formatLearnerTime,
  lastLearnerQuery,
  learnerDetailKey,
  learnerSearchKey,
  normaliseLearnerQuery,
  rememberLearnerQuery,
  searchLearners,
  type LearnerQueryReason,
} from './learners';

const COLUMN_HEADERS = [
  copy.learnersName,
  copy.learnersUsername,
  copy.learnersEmail,
  copy.learnersAccount,
  copy.learnersStatus,
  copy.learnersJoined,
  copy.learnersLastActive,
] as const;

/** A blank display name is "—". The same mark stands in for any other missing fact. */
function shown(value: string | null): string {
  if (value === null || value.trim().length === 0) return copy.learnersNone;
  return value;
}

function shownInstant(iso: string | null): string {
  if (iso === null) return copy.learnersNone;
  return formatLearnerTime(iso);
}

function queryErrorCopy(reason: LearnerQueryReason): string {
  switch (reason) {
    case 'too_short':
      return copy.learnersQueryTooShort;
    case 'too_long':
      return copy.learnersQueryTooLong;
  }
}

/**
 * `/learners` (`20 §5.3` screen 3). One box, submitted with Enter or Search.
 * Typing does not search: every search is audited on the server. The submitted
 * text stays in memory, never in the URL.
 */
export function LearnersPage(): ReactNode {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => lastLearnerQuery() ?? '');
  const [activeQ, setActiveQ] = useState<string | null>(() => lastLearnerQuery());
  const [fieldError, setFieldError] = useState<LearnerQueryReason | null>(null);

  const list = useQuery({
    queryKey: learnerSearchKey(activeQ ?? ''),
    queryFn: () => searchLearners(activeQ ?? ''),
    enabled: activeQ !== null,
    retry: false,
    // Back to search remounts this page. The cache already has this query's
    // hits; refetching would audit the same search again.
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });

  function submit(): void {
    const result = normaliseLearnerQuery(draft);
    if (!result.ok) {
      setFieldError(result.reason);
      return;
    }
    setFieldError(null);
    setDraft(result.q);
    rememberLearnerQuery(result.q);
    if (result.q === activeQ) {
      void list.refetch();
      return;
    }
    setActiveQ(result.q);
  }

  function onChange(value: string): void {
    setDraft(value);
    setFieldError(null);
  }

  return (
    <Stack gap={4}>
      <Text token="title-l" accessibilityRole="header">
        {copy.learnersTitle}
      </Text>
      <SearchForm draft={draft} error={fieldError} onChange={onChange} onSearch={submit} />
      <SearchResults
        active={activeQ !== null}
        loading={list.isLoading}
        failed={list.isError}
        error={list.error}
        hits={list.data?.data}
        onRetry={() => {
          void list.refetch();
        }}
        onOpen={(id) => {
          void navigate({ to: '/learners/$id', params: { id } });
        }}
      />
    </Stack>
  );
}

function SearchForm({
  draft,
  error,
  onChange,
  onSearch,
}: {
  readonly draft: string;
  readonly error: LearnerQueryReason | null;
  readonly onChange: (value: string) => void;
  readonly onSearch: () => void;
}): ReactNode {
  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSearch();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter') return;
    // The button is not a submit control, so Enter has to submit on its own.
    event.preventDefault();
    onSearch();
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap={3}>
        <SearchField
          value={draft}
          error={error === null ? undefined : queryErrorCopy(error)}
          onChange={onChange}
          onKeyDown={onKeyDown}
        />
        <HStack gap={3}>
          <Button label={copy.learnersSearch} onPress={onSearch} />
        </HStack>
      </Stack>
    </form>
  );
}

function SearchField({
  value,
  error,
  onChange,
  onKeyDown,
}: {
  readonly value: string;
  readonly error?: string;
  readonly onChange: (value: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}): ReactNode {
  const theme = useTheme();
  const face = textStyle('body-l');
  return (
    <Stack gap={2}>
      <label htmlFor="learner-query">
        <Text token="label-m" color="text/secondary">
          {copy.learnersQuery}
        </Text>
      </label>
      <input
        id="learner-query"
        value={value}
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error !== undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        style={{
          boxSizing: 'border-box',
          width: '100%',
          color: theme.colors['text/primary'],
          backgroundColor: theme.colors['bg/surface'],
          borderColor: theme.colors['border/strong'],
          // The same 1px hairline `Box` paints for `borderColor`.
          borderWidth: 1,
          borderStyle: 'solid',
          borderRadius: radius.md,
          paddingLeft: spaceAt(4),
          paddingRight: spaceAt(4),
          minHeight: layout.minTouchTarget,
          fontFamily: face.fontFamily,
          fontSize: face.fontSize,
          lineHeight: `${face.lineHeight}px`,
        }}
      />
      {error !== undefined ? (
        <Text token="body-s" color="danger/text">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}

function SearchResults({
  active,
  loading,
  failed,
  error,
  hits,
  onRetry,
  onOpen,
}: {
  readonly active: boolean;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly hits: readonly LearnerSearchHit[] | undefined;
  readonly onRetry: () => void;
  readonly onOpen: (id: string) => void;
}): ReactNode {
  // No request until a query passes the minimum. A disabled query stays
  // `pending`, which must not read as "Loading…".
  if (!active) return null;
  if (failed && error instanceof AdminApiError && error.status === 401) {
    return <Navigate to="/login" replace />;
  }
  if (loading) return <Text token="body-m">{copy.loading}</Text>;
  if (failed && error instanceof AdminApiError && error.status === 403) {
    return <Text token="body-m">{copy.learnersForbidden}</Text>;
  }
  if (failed || hits === undefined) return <ErrorRetry onRetry={onRetry} />;
  if (hits.length === 0) return <Text token="body-m">{copy.learnersEmpty}</Text>;
  return <ResultsTable hits={hits} onOpen={onOpen} />;
}

function ErrorRetry({ onRetry }: { readonly onRetry: () => void }): ReactNode {
  return (
    <Stack gap={3}>
      <Text token="body-m">{copy.unexpected}</Text>
      <Button label={copy.retry} variant="secondary" onPress={onRetry} />
    </Stack>
  );
}

function useLearnerCellStyle(): CSSProperties {
  const theme = useTheme();
  return {
    textAlign: 'left',
    verticalAlign: 'middle',
    padding: spaceAt(3),
    borderBottom: `1px solid ${theme.colors['border/hairline']}`,
    whiteSpace: 'nowrap',
  };
}

function ResultsTable({
  hits,
  onOpen,
}: {
  readonly hits: readonly LearnerSearchHit[];
  readonly onOpen: (id: string) => void;
}): ReactNode {
  const cell = useLearnerCellStyle();
  return (
    <div style={{ overflowX: 'auto', width: '100%' }}>
      <table
        aria-label={copy.learnersTitle}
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
          {hits.map((hit) => (
            <tr key={hit.id} onClick={() => onOpen(hit.id)} style={{ cursor: 'pointer' }}>
              <td style={cell}>
                <Link
                  to="/learners/$id"
                  params={{ id: hit.id }}
                  onClick={(event) => event.stopPropagation()}
                  style={{ textDecoration: 'none' }}
                >
                  <Text token="body-m">{shown(hit.displayName)}</Text>
                </Link>
              </td>
              <td style={cell}>
                <Text token="body-m">{shown(hit.username)}</Text>
              </td>
              <td style={cell}>
                <Text token="body-m">{shown(hit.emailMasked)}</Text>
              </td>
              <td style={cell}>
                <Text token="body-m">
                  {hit.isGuest ? copy.learnersGuest : copy.learnersAccount}
                </Text>
              </td>
              <td style={cell}>
                <Text token="body-m">{hit.status}</Text>
              </td>
              <td style={cell}>
                <Text token="body-m">{formatLearnerTime(hit.createdAt)}</Text>
              </td>
              <td style={cell}>
                <Text token="body-m">{shownInstant(hit.lastActiveAt)}</Text>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * `/learners/$id`. Read-only cards. No comp, repair, or deletion control —
 * not even a disabled one.
 */
export function LearnerDetailPage(): ReactNode {
  const { id } = useParams({ from: '/signed-in/learners/$id' });
  const detail = useQuery({
    queryKey: learnerDetailKey(id),
    queryFn: () => fetchLearner(id),
    retry: false,
  });

  return (
    <Stack gap={4}>
      <Text token="title-l" accessibilityRole="header">
        {copy.learnersTitle}
      </Text>
      <BackToSearch />
      <DetailBody
        loading={detail.isLoading}
        failed={detail.isError}
        error={detail.error}
        learner={detail.data}
        onRetry={() => {
          void detail.refetch();
        }}
      />
    </Stack>
  );
}

function BackToSearch(): ReactNode {
  return (
    <Link to="/learners" style={{ textDecoration: 'none' }}>
      <Text token="body-m" color="brand/text">
        {copy.learnersBack}
      </Text>
    </Link>
  );
}

function DetailBody({
  loading,
  failed,
  error,
  learner,
  onRetry,
}: {
  readonly loading: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly learner: LearnerDetail | undefined;
  readonly onRetry: () => void;
}): ReactNode {
  if (failed && error instanceof AdminApiError && error.status === 401) {
    return <Navigate to="/login" replace />;
  }
  if (loading) return <Text token="body-m">{copy.loading}</Text>;
  if (failed && error instanceof AdminApiError && error.status === 403) {
    return <Text token="body-m">{copy.learnersForbidden}</Text>;
  }
  if (failed && error instanceof AdminApiError && error.status === 404) {
    return <Text token="body-m">{copy.learnersNotFound}</Text>;
  }
  if (failed || learner === undefined) return <ErrorRetry onRetry={onRetry} />;
  return <DetailSummary learner={learner} />;
}

function DetailSummary({ learner }: { readonly learner: LearnerDetail }): ReactNode {
  return (
    <Stack gap={4}>
      <SummaryCard
        title={copy.learnersAccount}
        rows={[
          [copy.learnersName, shown(learner.displayName)],
          [copy.learnersUsername, shown(learner.username)],
          [copy.learnersEmail, shown(learner.email)],
          [copy.learnersGuest, learner.isGuest ? copy.learnersYes : copy.learnersNo],
          [copy.learnersStatus, learner.status],
          [copy.learnersJoined, formatLearnerTime(learner.createdAt)],
          [copy.learnersLastActive, shownInstant(learner.lastActiveAt)],
        ]}
      />
      <SummaryCard
        title={copy.learnersLevel}
        rows={[
          [copy.learnersBand, learner.level.band],
          [copy.learnersSubLevel, String(learner.level.subLevel)],
        ]}
      />
      <SummaryCard
        title={copy.learnersTotals}
        rows={[
          [copy.learnersXp, String(learner.totals.xp)],
          [copy.learnersPearls, String(learner.totals.pearls)],
          [copy.learnersLessons, String(learner.totals.lessonsCompleted)],
          [copy.learnersMistakes, String(learner.totals.openMistakes)],
        ]}
      />
      <SummaryCard
        title={copy.learnersStreak}
        rows={[
          [copy.learnersCurrent, String(learner.streak.current)],
          [copy.learnersLongest, String(learner.streak.longest)],
          // A calendar day, not an instant. Formatting it as local time could
          // move it across midnight for the person reading the card.
          [copy.learnersLastActiveDay, shown(learner.streak.lastActiveDate)],
        ]}
      />
      <SummaryCard
        title={copy.learnersForest}
        rows={[
          [copy.learnersTrees, String(learner.forest.trees)],
          [copy.learnersMatured, String(learner.forest.maturedWords)],
        ]}
      />
      <Text token="body-m">{copy.learnersUnavailable}</Text>
    </Stack>
  );
}

function SummaryCard({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly (readonly [string, string])[];
}): ReactNode {
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-s" accessibilityRole="header">
          {title}
        </Text>
        {rows.map(([label, value]) => (
          <Stack key={label} gap={1}>
            <Text token="label-m" color="text/secondary">
              {label}
            </Text>
            <Text token="body-m">{value}</Text>
          </Stack>
        ))}
      </Stack>
    </Card>
  );
}
