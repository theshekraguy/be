import { useCallback } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { layout, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  ListRow,
  NavBar,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { VocabPack } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getVocabPacks } from '../../src/api/client';
import { sectionBroken, sectionPending } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';
import {
  VOCAB_PACKS_QUERY_KEY,
  packListRowKey,
  packListRowSize,
  packListRowType,
  packListRows,
  packProgressLabel,
  packTitle,
  packTypeKey,
  packWordCountLabel,
  type PackListRow,
} from '../../src/vocab/view';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;

/**
 * Vocabulary pack browser (`03 LB-3`, AQ29). Detail template with NavBar.
 * Read-only — no outbox entry.
 */
export default function VocabPacksScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const packs = useQuery({
    queryKey: VOCAB_PACKS_QUERY_KEY,
    queryFn: () => getVocabPacks(apiConfig()),
    retry: 1,
  });
  const { refetch } = packs;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('vocab.title')}
        backLabel={t('nav.back')}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/review');
        }}
        testID="vocab-packs-nav"
      />
      {sectionPending(packs.data, packs.isPending, packs.isFetching) ? (
        <PacksSkeleton />
      ) : packs.data === undefined || sectionBroken(packs.isError, packs.data) ? (
        isNetworkFailure(packs.error) ? (
          <PacksSkeleton />
        ) : (
          <Box padding={5}>
            <ProblemCard error={packs.error} onRetry={() => void refetch()} />
          </Box>
        )
      ) : (
        <PackList
          packs={packs.data.data}
          onOpen={(slug) => router.push(`/vocab/${encodeURIComponent(slug)}`)}
        />
      )}
    </View>
  );
}

function PackList({
  packs,
  onOpen,
}: {
  readonly packs: readonly VocabPack[];
  readonly onOpen: (slug: string) => void;
}): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const { t, locale } = copy;
  const rows = packListRows(packs);

  return (
    <FlashList
      data={rows}
      renderItem={({ item }) => (
        <PackListItem row={item} locale={locale} copy={copy} onOpen={onOpen} />
      )}
      keyExtractor={packListRowKey}
      getItemType={packListRowType}
      ListEmptyComponent={
        <Box padding={5}>
          <Card>
            <Text token="body-m">{t('vocab.empty')}</Text>
          </Card>
        </Box>
      }
      contentContainerStyle={{
        paddingHorizontal: layout.gutterMobile,
        paddingBottom: layout.sectionGap,
      }}
      style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}
    />
  );
}

function PackListItem({
  row,
  locale,
  copy,
  onOpen,
}: {
  readonly row: PackListRow;
  readonly locale: 'bn' | 'en';
  readonly copy: ReturnType<typeof useLocale>;
  readonly onOpen: (slug: string) => void;
}): React.ReactElement {
  if (row.kind === 'section') {
    return (
      <Box paddingY={3}>
        <Text token="title-s" color="text/secondary">
          {copy.t(packTypeKey(row.packType))}
        </Text>
      </Box>
    );
  }
  const pack = row.pack;
  return (
    <View style={{ minHeight: packListRowSize(row) }}>
      <ListRow
        icon="book"
        label={packTitle(pack, locale, copy)}
        detail={packWordCountLabel(pack.wordCount, copy)}
        value={packProgressLabel(pack, copy)}
        onPress={() => onOpen(pack.slug)}
        testID={`vocab-pack-${pack.slug}`}
      />
    </View>
  );
}

function PacksSkeleton(): React.ReactElement {
  return (
    <Box padding={5}>
      <Stack gap={4}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
        <Skeleton width="100%" height={spaceAt(10)} borderRadius="md" />
        <Skeleton width="100%" height={spaceAt(10)} borderRadius="md" />
        <Skeleton width="100%" height={spaceAt(10)} borderRadius="md" />
      </Stack>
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
