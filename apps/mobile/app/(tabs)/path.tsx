import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter, useScrollToTop, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { opacity, radius, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  HilsaMark,
  PATH_NODE_SIZE,
  PathNode,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  TopBar,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { PathResponse } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getPath } from '../../src/api/client';
import { sectionPending, sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import {
  LESSON_NODE_ESTIMATE,
  UNIT_HEADER_ESTIMATE,
  currentRowIndex,
  pathRowKey,
  pathRowSize,
  pathRowType,
  pathRows,
  zigZagOffset,
  type LessonNodeRow,
  type PathRow,
  type UnitHeaderRow,
} from '../../src/path/rows';
import { reviewErrorKey } from '../../src/review/session';
import { TRAIL_DOT, rowTrail } from '../../src/path/trail';
import { UnitPackControl } from '../../src/offline/UnitPackControl';
import { useOfflinePath } from '../../src/offline/useOfflinePath';

/** The faint fish in the corner of a unit banner. */
const BANNER_FISH = spaceAt(12) + spaceAt(8);

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/** Centre the current row. 0 is the top of the viewport, 1 is the bottom. */
const CURRENT_VIEW_POSITION = 0.5;

/**
 * A row counts as on screen once this share of it is inside the viewport.
 * Below that the jump button stays, so the learner can bring the node back.
 */
const CURRENT_VISIBLE_PERCENT = 50;

/**
 * FlashList 2.3 (the version Expo SDK 58 pins) has no `onScrollToIndexFailed`.
 * `scrollToIndex` returns a promise, and `getLayout` throws until the list has
 * measured. Retry on the next frame — the list estimates from `getItemType`.
 */
const SCROLL_FRAME_RETRIES = 8;

const VIEWABILITY = { itemVisiblePercentThreshold: CURRENT_VISIBLE_PERCENT };

/**
 * The unit map (`03 PA-1`) — a tab root (`04 §6.7`). TopBar holds the screen
 * title; unit name and progress stay as the first block under the bar.
 *
 * A read: coming back from a lesson refetches, and nothing is written here, so
 * there is no outbox entry (I2). Offline is the app's one banner (`04 §6.11`). A
 * lesson finished offline counts as finished here until the sync (`pathMirror.ts`).
 *
 * The root layout already insets the safe area, so the jump button's offset
 * is inside that inset rather than added to it again.
 */
export default function PathScreen(): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const path = useQuery({
    queryKey: ['learn', 'path'],
    queryFn: () => getPath(apiConfig()),
    retry: 1,
  });
  const { refetch } = path;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  // A lesson finished from a downloaded pack opens the next one at once, before the
  // server has the completion (I2); the server's path replaces this after the sync.
  const device = useOfflinePath(path.data);

  const view = sectionView({
    hasData: path.data !== undefined,
    isPending: sectionPending(path.data, path.isPending, path.isFetching),
    isError: path.isError,
    networkFailure: isNetworkFailure(path.error),
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <TopBar title={t('nav.learn')} testID="path-top" />
      {view === 'skeleton' ? (
        <PathSkeleton />
      ) : view === 'error' ? (
        <Box padding={5}>
          <ProblemCard error={path.error} onRetry={() => void path.refetch()} />
        </Box>
      ) : device.path !== undefined ? (
        <PathList data={device.path} />
      ) : (
        <PathSkeleton />
      )}
    </View>
  );
}

function PathList({ data }: { readonly data: PathResponse }): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const { t } = copy;
  const rows = useMemo(() => pathRows(data.units, copy), [data.units, copy]);
  const currentId = data.currentLessonId;
  const currentIndex = currentRowIndex(rows, currentId);
  const listRef = useRef<FlashListRef<PathRow>>(null);
  useScrollToTop(listRef);
  const centered = useRef(false);
  const reduceMotionRef = useRef(theme.reduceMotion);
  reduceMotionRef.current = theme.reduceMotion;
  const currentIdRef = useRef(currentId);
  currentIdRef.current = currentId;
  const [currentVisible, setCurrentVisible] = useState(false);
  const seenId = useRef(currentId);
  if (seenId.current !== currentId) {
    seenId.current = currentId;
    setCurrentVisible(false);
  }

  const onViewableItemsChanged = useRef(
    (info: { viewableItems: ReadonlyArray<{ item: PathRow; isViewable: boolean }> }) => {
      const id = currentIdRef.current;
      const visible =
        id !== null &&
        info.viewableItems.some(
          (token) =>
            token.isViewable && token.item.kind === 'lesson-node' && token.item.lessonId === id,
        );
      setCurrentVisible((prev) => (prev === visible ? prev : visible));
    },
  ).current;

  const onLoad = useCallback(() => {
    if (centered.current) return;
    centered.current = true;
    if (currentIndex === null) return;
    // First load lands on the current row without animation, even when motion is on.
    scrollToRow(listRef, currentIndex, false);
  }, [currentIndex]);

  const onJump = useCallback(() => {
    if (currentIndex === null) return;
    scrollToRow(listRef, currentIndex, !reduceMotionRef.current);
  }, [currentIndex]);

  useEffect(() => {
    listRef.current?.recomputeViewableItems();
  }, [currentId]);

  const showJump = currentId !== null && !currentVisible;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <FlashList
        ref={listRef}
        data={rows}
        renderItem={renderRow}
        keyExtractor={pathRowKey}
        getItemType={pathRowType}
        ListEmptyComponent={EmptyPath}
        ListHeaderComponent={ListTopGap}
        ListFooterComponent={ListBottomGap}
        viewabilityConfig={VIEWABILITY}
        onViewableItemsChanged={onViewableItemsChanged}
        onLoad={onLoad}
        {...(currentIndex !== null ? { initialScrollIndex: currentIndex } : {})}
        style={{ flex: 1 }}
      />
      {showJump ? (
        <View style={{ position: 'absolute', right: spaceAt(5), bottom: spaceAt(5) }}>
          {/* TODO(spec): the brief names the button and not its words. */}
          <Button variant="secondary" size="sm" label={t('path.jump')} onPress={onJump} />
        </View>
      ) : null}
    </View>
  );
}

function scrollToRow(
  listRef: RefObject<FlashListRef<PathRow> | null>,
  index: number,
  animated: boolean,
  attempt = 0,
): void {
  const list = listRef.current;
  if (list === null) {
    retryScroll(listRef, index, animated, attempt);
    return;
  }
  try {
    list.getLayout(index);
  } catch {
    retryScroll(listRef, index, animated, attempt);
    return;
  }
  void finishScroll(list, listRef, index, animated, attempt);
}

async function finishScroll(
  list: FlashListRef<PathRow>,
  listRef: RefObject<FlashListRef<PathRow> | null>,
  index: number,
  animated: boolean,
  attempt: number,
): Promise<void> {
  try {
    await list.scrollToIndex({ index, animated, viewPosition: CURRENT_VIEW_POSITION });
  } catch {
    retryScroll(listRef, index, animated, attempt);
  }
}

function retryScroll(
  listRef: RefObject<FlashListRef<PathRow> | null>,
  index: number,
  animated: boolean,
  attempt: number,
): void {
  if (attempt >= SCROLL_FRAME_RETRIES) return;
  requestAnimationFrame(() => {
    scrollToRow(listRef, index, animated, attempt + 1);
  });
}

function renderRow({ item }: { readonly item: PathRow }): React.ReactElement {
  if (item.kind === 'unit-header') return <UnitHeader row={item} />;
  return <LessonRow row={item} />;
}

/**
 * The unit as a banner (P86): the level, the unit's name, how far along it is,
 * on the brand tint with the faint brand fish — a chapter opening, not a label.
 */
function UnitHeader({ row }: { readonly row: UnitHeaderRow }): React.ReactElement {
  const fraction = row.total > 0 ? row.done / row.total : 0;
  return (
    <View
      style={{
        minHeight: pathRowSize(row),
        justifyContent: 'center',
        paddingVertical: spaceAt(4),
        paddingHorizontal: spaceAt(5),
      }}
    >
      <Box background="brand/tint" borderRadius="lg" padding={5} style={{ overflow: 'hidden' }}>
        <HilsaMark
          width={BANNER_FISH}
          opacity={opacity.decorativeMark}
          style={{ position: 'absolute', right: -spaceAt(4), bottom: -spaceAt(2) }}
        />
        <Stack gap={2}>
          <Text token="label-m" color="brand/text">
            {row.cefr}
          </Text>
          <Text token="title-m" accessibilityRole="header">
            {row.heading}
          </Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              height: spaceAt(3),
              width: '70%',
              borderRadius: radius.pill,
              overflow: 'hidden',
            }}
          >
            <Box background="bg/surface" style={{ height: '100%', width: '100%' }}>
              {fraction > 0 ? (
                <Box
                  background="brand/fill"
                  style={{
                    height: '100%',
                    width: '100%',
                    transform: [{ scaleX: fraction }],
                    transformOrigin: 'left center',
                  }}
                />
              ) : null}
            </Box>
          </View>
          <Text token="body-s" color="text/secondary">
            {row.doneLabel}
          </Text>
          <UnitPackControl unitId={row.unitId} heading={row.heading} />
        </Stack>
      </Box>
    </View>
  );
}

function LessonRow({ row }: { readonly row: LessonNodeRow }): React.ReactElement {
  const router = useRouter();
  const theme = useTheme();
  const open = useCallback(() => {
    router.push(`/lesson/${row.lessonId}` as Href);
  }, [router, row.lessonId]);
  const height = pathRowSize(row);
  const dots = useMemo(
    () => [
      ...rowTrail(row.incoming, null, height).map((p) => ({ ...p, done: row.incoming?.done })),
      ...rowTrail(null, row.outgoing, height).map((p) => ({ ...p, done: row.outgoing?.done })),
    ],
    [row.incoming, row.outgoing, height],
  );
  return (
    <View style={{ height, justifyContent: 'center', alignItems: 'center' }}>
      {/* The trail sits behind the node, drawn from the row's centre line. */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', top: 0, left: '50%', width: 0, height }}
      >
        {dots.map((dot, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: dot.x - TRAIL_DOT / 2,
              top: dot.y - TRAIL_DOT / 2,
              width: TRAIL_DOT,
              height: TRAIL_DOT,
              borderRadius: TRAIL_DOT / 2,
              backgroundColor:
                dot.done === true ? theme.colors['success/fill'] : theme.colors['border/strong'],
            }}
          />
        ))}
      </View>
      <View style={{ transform: [{ translateX: zigZagOffset(row.lessonIndex) }] }}>
        <PathNode
          status={row.status}
          {...(row.title !== null ? { title: row.title } : {})}
          {...(row.status === 'locked' ? {} : { onPress: open })}
          testID={row.key}
        />
      </View>
    </View>
  );
}

function ListTopGap(): React.ReactElement {
  return <Box style={{ height: spaceAt(4) }} />;
}

/** Room so the last node can sit above the jump button. */
function ListBottomGap(): React.ReactElement {
  return <Box style={{ height: spaceAt(12) }} />;
}

function EmptyPath(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Box paddingX={5} paddingY={4}>
      {/* TODO(spec): PA-1 does not say what an empty path shows. */}
      <Text token="body-m">{t('path.empty')}</Text>
    </Box>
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

function PathSkeleton(): React.ReactElement {
  return (
    <View style={{ flex: 1, padding: spaceAt(5) }}>
      <Stack gap={4}>
        <HeaderBlock />
        <NodeBlock index={0} />
        <NodeBlock index={1} />
        <NodeBlock index={2} />
        <HeaderBlock />
        <NodeBlock index={3} />
      </Stack>
    </View>
  );
}

function HeaderBlock(): React.ReactElement {
  return (
    <Stack gap={1} style={{ minHeight: UNIT_HEADER_ESTIMATE, justifyContent: 'center' }}>
      <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
      <TextSkeleton lineHeight={BODY_LINE} lines={1} />
    </Stack>
  );
}

function NodeBlock({ index }: { readonly index: number }): React.ReactElement {
  return (
    <View
      style={{
        minHeight: LESSON_NODE_ESTIMATE,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: zigZagOffset(index) }],
      }}
    >
      <Skeleton width={PATH_NODE_SIZE} height={PATH_NODE_SIZE} borderRadius="pill" />
    </View>
  );
}
