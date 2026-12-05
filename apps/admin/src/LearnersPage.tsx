import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from '@tanstack/react-router';
import { layout } from '@boro/tokens';
import type { LearnerDetail, LearnerSearchHit } from '@boro/schemas';
import { Button, Card, HStack, Stack, Text, spaceAt } from '@boro/ui';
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
import { ErrorRetry, HeaderText, PageHeader, useControlStyle, useTableStyles } from './ui';

/** The search box is about as wide as the longest thing typed in it: a full UUID. */
const SEARCH_MAX_WIDTH = layout.contentMaxWidth;

/** A summary card's narrowest, so three sit side by side in the admin column. */
const SUMMARY_CARD_MIN = layout.contentMaxWidth / 2;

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
    <Stack gap={5}>
      <PageHeader title={copy.learnersTitle} description={copy.screenAbout.learners} />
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
      <Stack gap={3} align="flex-start">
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
  const control = useControlStyle();
  return (
    <Stack gap={2} style={{ width: '100%', maxWidth: SEARCH_MAX_WIDTH }}>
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
        aria-describedby="learner-query-help"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        style={control}
      />
      <div id="learner-query-help">
        <Text token="body-s" color="text/secondary">
          {copy.learnersQueryHelp}
        </Text>
      </div>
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

function ResultsTable({
  hits,
  onOpen,
}: {
  readonly hits: readonly LearnerSearchHit[];
  readonly onOpen: (id: string) => void;
}): ReactNode {
  const { frame, table, head, cell } = useTableStyles();
  return (
    <div style={frame}>
      <table aria-label={copy.learnersTitle} style={table}>
        <thead>
          <tr>
            {COLUMN_HEADERS.map((header) => (
              <th key={header} scope="col" style={head}>
                <HeaderText>{header}</HeaderText>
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
    <Stack gap={5}>
      <PageHeader title={copy.learnersTitle} />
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
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(auto-fill, minmax(${SUMMARY_CARD_MIN}px, 1fr))`,
          gap: spaceAt(4),
          alignItems: 'start',
        }}
      >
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
      </div>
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
          <HStack key={label} gap={3} justify="space-between" align="center" wrap>
            <Text token="body-m" color="text/secondary">
              {label}
            </Text>
            <Text token="label-m">{value}</Text>
          </HStack>
        ))}
      </Stack>
    </Card>
  );
}
