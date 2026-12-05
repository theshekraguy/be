/**
 * Forest share card — Deep-zone, theme-independent (`04 §9`).
 *
 * Laid out at `SHARE_CARD.logicalWidth` × `logicalHeight` (4:5) so type tokens
 * read at phone scale; capture still requests 1080×1350 pixels.
 * TODO(spec): other sizes (square / story / OG). TODO(spec): Ilu avatar once art exists.
 */
import { useState } from 'react';
import { View, StyleSheet, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import type { ForestResponse } from '@boro/schemas';
import { SHARE_CARD, palette } from '@boro/tokens';
import { RankInsignia, Stack, Text, ThemeProvider, useLocale } from '@boro/ui';
import type { ShareCardModel } from './card';
import { StaticForestSilhouette } from './StaticForestSilhouette';

export interface ShareCardViewProps {
  readonly forest: ForestResponse;
  readonly model: ShareCardModel;
}

const PAD = SHARE_CARD.safePadding;
const SILHOUETTE_MIN_H = SHARE_CARD.silhouetteMinHeight;
const GAP = SHARE_CARD.blockGap;
/** Light text on meghna — Deep zone ignores the ambient theme (`04 §8`). */
const ON_DEEP = palette.silver[50];
const ON_DEEP_MUTED = palette.silver[300];

/**
 * The meghna gradient, drawn by the card's own view — not a Skia canvas behind the
 * text. On Android a Skia canvas is a `TextureView`, and react-native-view-shot draws
 * every `TextureView` *over* the captured view (`ViewShot.java`: `view.draw`, then each
 * texture's bitmap on top), so a full-card canvas hid every word in the shared PNG
 * while the preview showed them (founder's phone pass, 2026-12-05, P157). The forest
 * silhouette is still a canvas; nothing is drawn over its band.
 */
export const SHARE_CARD_GRADIENT: NonNullable<ViewStyle['backgroundImage']> = [
  {
    type: 'linear-gradient',
    direction: 'to bottom',
    colorStops: [{ color: palette.meghna[700] }, { color: palette.meghna[900] }],
  },
];

export function ShareCardView({ forest, model }: ShareCardViewProps): React.ReactElement {
  const { t } = useLocale();
  const contentWidth = SHARE_CARD.logicalWidth - PAD * 2;
  // The silhouette takes whatever height the text leaves, so a headline that wraps
  // to two lines in Bangla can never push the wordmark off the card (web QA,
  // 2026-11-25: a fixed 180 overflowed the 450 card by ~50).
  const [bandHeight, setBandHeight] = useState(0);
  const onBandLayout = (event: LayoutChangeEvent): void => {
    setBandHeight(Math.floor(event.nativeEvent.layout.height));
  };

  return (
    <View
      style={styles.card}
      collapsable={false}
      testID="forest-share-card"
      // Accessibility is on the preview wrapper; the capture surface stays quiet.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* Four blocks; the silhouette band absorbs the leftover height and stays the hero. */}
      <View style={styles.body}>
        <Stack gap={1}>
          <Text token="display-m" align="center" style={{ color: ON_DEEP }}>
            {t(model.headlineKey, { count: model.treeCount })}
          </Text>
          <Text token="body-m" align="center" style={{ color: ON_DEEP_MUTED }}>
            {t(model.sublineKey, { count: model.treeCount })}
          </Text>
        </Stack>

        <View style={styles.band} onLayout={onBandLayout}>
          {bandHeight > 0 ? (
            <StaticForestSilhouette forest={forest} width={contentWidth} height={bandHeight} />
          ) : null}
        </View>

        <Stack gap={1}>
          {/*
            Latin tabular figure so a screenshot reads the same in either
            language toggle. TODO(spec): follow the learner numeral setting.
          */}
          <Text token="num-hero" align="center" style={{ color: ON_DEEP }}>
            {String(model.totalMaturedWords)}
          </Text>
          <Text token="body-m" align="center" style={{ color: ON_DEEP_MUTED }}>
            {t(model.wordsLabelKey)}
          </Text>
          {model.showInsignia && model.rank !== null && model.pips !== null ? (
            <View style={{ marginTop: GAP, alignItems: 'center' }}>
              {/*
                Card is Deep-zone regardless of the ambient theme (`04 §8` / §9).
                Force dark so RankInsignia's `text/primary` stays light on meghna.
              */}
              <ThemeProvider appearance="dark">
                <RankInsignia rank={model.rank} pips={model.pips} size="lg" />
              </ThemeProvider>
            </View>
          ) : null}
        </Stack>

        <Stack gap={1}>
          <Text token="display-m" align="center" style={{ color: ON_DEEP }}>
            {t(model.wordmarkKey)}
          </Text>
          <Text token="body-s" align="center" style={{ color: ON_DEEP_MUTED }}>
            {t(model.domainKey)}
          </Text>
        </Stack>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: SHARE_CARD.logicalWidth,
    height: SHARE_CARD.logicalHeight,
    overflow: 'hidden',
    backgroundColor: palette.meghna[900],
    backgroundImage: SHARE_CARD_GRADIENT,
  },
  body: {
    flex: 1,
    padding: PAD,
  },
  band: {
    flex: 1,
    minHeight: SILHOUETTE_MIN_H,
    marginVertical: GAP,
  },
});
