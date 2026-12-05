import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { REPORT } from '@boro/learning-engine';
import type { ReportPeriod, ReportResponse } from '@boro/schemas';
import { layout, radius, space, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  HStack,
  NavBar,
  Pressable,
  SkillRadar,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import { apiConfig } from '../src/api/config';
import { getProgress, getReport, getSettings } from '../src/api/client';
import { sectionPending, sectionView } from '../src/home/state';
import { isNetworkFailure } from '../src/net/connectivity';
import {
  focusLine,
  heatFill,
  heatMapRows,
  progressQueryKey,
  radarAxes,
  radarCaption,
  reportQueryKey,
  reportTotals,
  resolveDailyGoalXp,
  type HeatSlot,
} from '../src/report/view';
import { reviewErrorKey } from '../src/review/session';
import { SETTINGS_QUERY_KEY } from '../src/settings/state';

const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * Weekly and monthly report (`03 AS-6`, `AS-7`) — a detail screen (`04 §6.7`).
 * Read-only, so there is no outbox entry (I2). Achievements and the forest do
 * not emit a screen-view event, so this screen does not either.
 *
 * Week is the default. Each period is its own cached query. The tz offset is
 * the same one home sends. The heat-map's daily goal comes from progress, then
 * settings, then the engine's regular goal. Offline is the app's one banner
 * (`04 §6.11`).
 */
export default function ReportScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const tzOffsetMinutes = -new Date().getTimezoneOffset();

  const report = useQuery({
    queryKey: reportQueryKey(period, tzOffsetMinutes),
    queryFn: () => getReport(apiConfig(), period, tzOffsetMinutes),
    retry: 1,
  });
  const progress = useQuery({
    queryKey: progressQueryKey(tzOffsetMinutes),
    queryFn: () => getProgress(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });
  const settings = useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => getSettings(apiConfig()),
    retry: 1,
  });
  const { refetch } = report;
  const refetchProgress = progress.refetch;

  useFocusEffect(
    useCallback(() => {
      void refetch();
      void refetchProgress();
    }, [refetch, refetchProgress]),
  );

  const goalXp = resolveDailyGoalXp(progress.data?.today.goalXp, settings.data?.dailyGoal);

  const view = sectionView({
    hasData: report.data !== undefined,
    isPending: sectionPending(report.data, report.isPending, report.isFetching),
    isError: report.isError,
    networkFailure: isNetworkFailure(report.error),
  });

  let body: React.ReactElement;
  if (view === 'skeleton') {
    body = <ReportSkeleton />;
  } else if (view === 'error') {
    body = <ProblemCard error={report.error} onRetry={() => void report.refetch()} />;
  } else if (report.data !== undefined) {
    body = <Loaded data={report.data} goalXp={goalXp} />;
  } else {
    body = <ReportSkeleton />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('report.title')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
        testID="report-nav"
      />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: spaceAt(5) }}>
        <Stack gap={7}>
          <PeriodToggle period={period} onChange={setPeriod} />
          {body}
        </Stack>
      </ScrollView>
    </View>
  );
}

function PeriodToggle({
  period,
  onChange,
}: {
  readonly period: ReportPeriod;
  readonly onChange: (period: ReportPeriod) => void;
}): React.ReactElement {
  return (
    <HStack gap={2}>
      <PeriodOption
        labelKey="report.week"
        selected={period === 'week'}
        onPress={() => onChange('week')}
      />
      <PeriodOption
        labelKey="report.month"
        selected={period === 'month'}
        onPress={() => onChange('month')}
      />
    </HStack>
  );
}

function PeriodOption({
  labelKey,
  selected,
  onPress,
}: {
  readonly labelKey: 'report.week' | 'report.month';
  readonly selected: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  const label = t(labelKey);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flex: 1 }}
    >
      <Box
        background={selected ? 'brand/fill' : 'bg/surface'}
        borderColor={selected ? 'brand/fill' : 'border/strong'}
        borderRadius="pill"
        paddingY={3}
        style={{ minHeight: layout.minTouchTarget, justifyContent: 'center' }}
      >
        <Text token="label-l" align="center" color={selected ? 'text/on-brand' : 'text/secondary'}>
          {label}
        </Text>
      </Box>
    </Pressable>
  );
}

function Loaded({
  data,
  goalXp,
}: {
  readonly data: ReportResponse;
  readonly goalXp: number;
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const totals = reportTotals(data, copy);
  const rows = heatMapRows(data.days, goalXp, copy);
  const axes = radarAxes(data.skills, copy);
  const focus = focusLine(data.focusNext, copy);

  return (
    <Stack gap={7}>
      <Stack gap={3}>
        {totals.map((line) => (
          <HStack key={line.id} justify="space-between" align="center">
            <Text token="body-m" style={{ flex: 1 }}>
              {line.label}
            </Text>
            <Text token="title-s">{line.value}</Text>
          </HStack>
        ))}
      </Stack>
      {rows.length > 0 ? (
        <Stack gap={3}>
          <Text token="title-s" accessibilityRole="header">
            {t('report.heatmap')}
          </Text>
          <HeatMap rows={rows} />
        </Stack>
      ) : null}
      <Stack gap={3}>
        <Text token="title-s" accessibilityRole="header">
          {t('report.skills')}
        </Text>
        <SkillRadar axes={axes} />
        <Text token="body-s" color="text/secondary" testID="report-radar-caption">
          {radarCaption(axes, copy)}
        </Text>
        {focus !== null ? <Text token="body-m">{focus}</Text> : null}
      </Stack>
    </Stack>
  );
}

function HeatMap({
  rows,
}: {
  readonly rows: readonly { readonly slots: readonly HeatSlot[] }[];
}): React.ReactElement {
  return (
    <Stack gap={1}>
      {rows.map((row, index) => (
        <HStack key={rowKey(row.slots, index)} gap={1}>
          {row.slots.map((slot, slotIndex) =>
            slot.kind === 'day' ? (
              <HeatCell key={slot.date} slot={slot} />
            ) : (
              <View
                key={`pad-${slotIndex}`}
                accessibilityElementsHidden
                importantForAccessibility="no"
                style={{ flex: 1, aspectRatio: 1 }}
              />
            ),
          )}
        </HStack>
      ))}
    </Stack>
  );
}

function rowKey(slots: readonly HeatSlot[], index: number): string {
  const day = slots.find((slot) => slot.kind === 'day');
  return day !== undefined && day.kind === 'day' ? day.date : `row-${index}`;
}

function HeatCell({
  slot,
}: {
  readonly slot: Extract<HeatSlot, { kind: 'day' }>;
}): React.ReactElement {
  const theme = useTheme();
  const fill = heatFill(slot.level);
  const backgroundColor = fill.kind === 'token' ? theme.colors[fill.token] : fill.color;
  return (
    <View
      accessibilityLabel={slot.label}
      style={{
        flex: 1,
        aspectRatio: 1,
        backgroundColor,
        borderRadius: radius.xs,
      }}
    />
  );
}

function ProblemCard({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
        <Button label={t('error.retry')} onPress={onRetry} />
      </Stack>
    </Card>
  );
}

function ReportSkeleton(): React.ReactElement {
  return (
    <Stack gap={4}>
      <TextSkeleton lineHeight={BODY_LINE} lines={8} />
      <HStack gap={1}>
        {Array.from({ length: REPORT.weekDays }, (_, index) => (
          <Skeleton key={index} width={space[6]} height={space[6]} borderRadius="xs" />
        ))}
      </HStack>
      <Skeleton width={space[13] * 2} height={space[13] * 2} borderRadius="pill" />
    </Stack>
  );
}
