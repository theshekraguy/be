/**
 * Preview sheet for the forest share card — language toggle, scaled preview,
 * capture + OS share (`04 §9`, P78).
 *
 * One logical-sized card: the sheet scales it by `previewWidth / logicalWidth`
 * for the preview; `captureRef` still asks for 1080×1350 pixels.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ForestResponse, ProgressResponse } from '@boro/schemas';
import { SHARE_CARD } from '@boro/tokens';
import { BottomSheet, Button, HStack, Stack, Text, useLocale } from '@boro/ui';
import { analytics } from '../../analytics/analytics';
import { rankProps } from '../../home/state';
import { buildShareCardModel, type ShareCardLanguage, type ShareCardModel } from './card';
import { captureShareCardPng, shareCapturedPng } from './capture';
import { ShareCardView } from './ShareCardView';

export interface ShareSheetProps {
  readonly visible: boolean;
  readonly forest: ForestResponse;
  /** `GET /v1/me/progress` level — insignia omitted when missing. */
  readonly progress: ProgressResponse | undefined;
  readonly onClose: () => void;
}

const PREVIEW_SCALE = SHARE_CARD.previewWidth / SHARE_CARD.logicalWidth;
const PREVIEW_HEIGHT = Math.round(SHARE_CARD.logicalHeight * PREVIEW_SCALE);

export function ShareSheet({
  visible,
  forest,
  progress,
  onClose,
}: ShareSheetProps): React.ReactElement | null {
  const { t } = useLocale();
  const [language, setLanguage] = useState<ShareCardLanguage>('bn');
  const [sharing, setSharing] = useState(false);
  const [failed, setFailed] = useState(false);
  const cardRef = useRef<React.ComponentRef<typeof View>>(null);

  const model = useMemo(() => {
    const badge = progress === undefined ? null : rankProps(progress.level);
    return buildShareCardModel({
      forest,
      rank: badge,
      language,
    });
  }, [forest, progress, language]);

  const onShare = useCallback(async () => {
    if (model === null || sharing) return;
    setSharing(true);
    setFailed(false);
    try {
      const uri = await captureShareCardPng(cardRef);
      const outcome = await shareCapturedPng(uri);
      if (outcome === 'shared') {
        // On Android, shareAsync resolves on dismiss too — see P78 / event doc.
        analytics.emit('forest.share_card_shared', {
          trees: model.treeCount,
          language: model.language,
        });
      }
    } catch {
      setFailed(true);
    } finally {
      setSharing(false);
    }
  }, [model, sharing]);

  if (model === null) return null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('forest.share')}
      testID="forest-share-sheet"
    >
      <Stack gap={4}>
        <HStack gap={3}>
          <LangChip
            label={t('forest.share.langBn')}
            selected={language === 'bn'}
            onPress={() => setLanguage('bn')}
          />
          <LangChip
            label={t('forest.share.langEn')}
            selected={language === 'en'}
            onPress={() => setLanguage('en')}
          />
        </HStack>

        <CardPreview model={model} forest={forest} cardRef={cardRef} />

        {failed ? (
          <Text token="body-m" color="text/secondary">
            {t('forest.share.fail')}
          </Text>
        ) : null}

        <Button
          variant="slab"
          size="lg"
          label={t('forest.share')}
          loading={sharing}
          onPress={() => void onShare()}
          testID="forest-share-confirm"
        />
      </Stack>
    </BottomSheet>
  );
}

function LangChip({
  label,
  selected,
  onPress,
}: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Button
      variant={selected ? 'primary' : 'secondary'}
      size="sm"
      label={label}
      onPress={onPress}
    />
  );
}

/**
 * One logical card: outer frame clips the scaled preview; the inner host (the
 * capture target) stays at logical size with no transform of its own.
 */
function CardPreview({
  model,
  forest,
  cardRef,
}: {
  readonly model: ShareCardModel;
  readonly forest: ForestResponse;
  readonly cardRef: React.RefObject<React.ComponentRef<typeof View> | null>;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <View
      style={styles.previewFrame}
      accessibilityRole="image"
      accessibilityLabel={t('forest.share.previewA11y')}
    >
      <View style={styles.previewScale}>
        <View ref={cardRef} collapsable={false}>
          <ShareCardView forest={forest} model={model} />
        </View>
      </View>
    </View>
  );
}

/** Emit when the sheet opens — the tab calls this once on open. */
export function emitShareCardOpened(trees: number): void {
  analytics.emit('forest.share_card_opened', { trees });
}

const styles = StyleSheet.create({
  previewFrame: {
    width: SHARE_CARD.previewWidth,
    height: PREVIEW_HEIGHT,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  previewScale: {
    width: SHARE_CARD.logicalWidth,
    height: SHARE_CARD.logicalHeight,
    transform: [{ scale: PREVIEW_SCALE }],
    transformOrigin: 'top left',
  },
});
