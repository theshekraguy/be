import { useId, type ReactNode } from 'react';
import { View } from 'react-native';
import { radius, space, type SemanticToken } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

/**
 * Diameters from the space scale. The current node is the larger one so the
 * place to start reads without a second colour channel (R5, `03 PA-1`).
 */
export const PATH_NODE_SIZE = space[11];
export const PATH_NODE_CURRENT_SIZE = space[12];

export type PathNodeStatus = 'complete' | 'current' | 'locked';

export interface PathNodeProps {
  readonly status: PathNodeStatus;
  /**
   * The lesson title, already chosen for the learner's locale. Omitted when
   * the lesson has no title yet — the node then speaks its state.
   */
  readonly title?: string;
  readonly onPress?: () => void;
  readonly testID?: string;
}

interface Skin {
  readonly fill: SemanticToken;
  readonly icon: IconName | null;
  readonly iconColor: SemanticToken;
}

/**
 * A record rather than a switch: a new state does not compile until it has a
 * skin, so locked cannot silently fall through to the brand fill.
 *
 * Complete sits on `success/fill`, which is the white-text step in light and
 * the lighter kelp in dark, so the check uses `text/on-brand` — that token
 * flips with the theme. The lock sits on sunken, where `text/tertiary` is the
 * muted icon the badge already uses. Nothing is typed on the fill.
 */
const SKINS: Record<PathNodeStatus, Skin> = {
  complete: { fill: 'success/fill', icon: 'check', iconColor: 'text/on-brand' },
  current: { fill: 'brand/fill', icon: 'play', iconColor: 'text/on-brand' },
  locked: { fill: 'bg/surface-sunken', icon: 'lock', iconColor: 'text/tertiary' },
};

function stateWord(
  status: PathNodeStatus,
  t: (key: 'lesson.start' | 'path.lessonComplete' | 'path.lessonLocked') => string,
): string {
  if (status === 'current') return t('lesson.start');
  if (status === 'complete') return t('path.lessonComplete');
  return t('path.lessonLocked');
}

/**
 * The spoken name. A blank title is treated as no title.
 *
 * TODO(spec): the brief does not say what a node with no lesson title is called.
 * The state word is the name, so a screen reader can tell the circles apart.
 */
function spokenName(status: PathNodeStatus, title: string | undefined, word: string): string {
  const name = title?.trim() ?? '';
  if (name.length === 0) return word;
  return `${name}, ${word}`;
}

/**
 * One node on the unit map (`03 PA-1`).
 *
 * `complete` and `current` open the lesson. `locked` does not: it is disabled
 * and says why. The "Start" label sits beside the current node, on the page,
 * never on the fill. No animation — the scroll is the only motion, and the
 * screen owns that — so reduced motion and `lite` change nothing here.
 */
export function PathNode({ status, title, onPress, testID }: PathNodeProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const skin = SKINS[status];
  const locked = status === 'locked';
  const diameter = status === 'current' ? PATH_NODE_CURRENT_SIZE : PATH_NODE_SIZE;
  const word = stateWord(status, t);
  const hint = t('path.lockedHint');
  const hintId = useId();

  return (
    <Pressable
      accessibilityLabel={spokenName(status, title, word)}
      {...(locked ? { accessibilityHint: hint, accessibilityDescribedBy: hintId } : {})}
      accessibilityState={locked ? { disabled: true } : undefined}
      disabled={locked}
      haptic={locked ? undefined : 'buttonPress'}
      onPress={locked ? undefined : onPress}
      {...(testID !== undefined ? { testID } : {})}
    >
      {/* The disc is the node's whole layout box, so it sits exactly on its lane
          and the path's trail meets it (P87). The "শুরু করো" word hangs to its right,
          out of flow. */}
      <View>
        <View
          testID="path-node-disc"
          style={{
            width: diameter,
            height: diameter,
            borderRadius: radius.pill,
            backgroundColor: theme.colors[skin.fill],
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {skin.icon !== null ? <Icon name={skin.icon} size="lg" color={skin.iconColor} /> : null}
        </View>
        {status === 'current' ? (
          <View
            style={{
              position: 'absolute',
              left: diameter + space[3],
              top: 0,
              bottom: 0,
              justifyContent: 'center',
            }}
          >
            <Text token="label-l" color="brand/text" numberOfLines={1}>
              {word}
            </Text>
          </View>
        ) : null}
      </View>
      {locked ? (
        // Off the layout, still in the accessibility tree: web reads it via
        // aria-describedby, and the native hint is `accessibilityHint`.
        <View
          nativeID={hintId}
          style={{ position: 'absolute', width: space[1], height: space[1], overflow: 'hidden' }}
        >
          <Text token="body-s">{hint}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
