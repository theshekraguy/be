import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { duration, layout } from '@boro/tokens';
import { Pressable } from '../primitives/Pressable.js';
import { Card } from './Card.js';

export interface ToastProps {
  readonly children: ReactNode;
  readonly onDismiss: () => void;
  /** Already localised. Announced politely when the toast appears. */
  readonly accessibilityLabel: string;
  /**
   * `overlay` (default) pins to the top of the safe area and paints over
   * siblings. `flow` stays in layout so the host can push content down —
   * used on the lesson results screen so the toast does not cover the card.
   */
  readonly layout?: 'overlay' | 'flow';
  readonly testID?: string;
}

/**
 * An overlay card at the top of the safe area (`04 §6` Toast).
 *
 * The app shell already insets the safe area, so `top: 0` is that edge. Static
 * show and hide: no entrance animation in this task, so reduced-motion and
 * `lite` have nothing to switch off. A tap dismisses it, and so does
 * `duration.toastDismiss`. One dismiss wins — a tap and the timer must not
 * both advance a queue.
 *
 * Mount one toast per item (`key` the id). The timer starts at mount.
 */
export function Toast({
  children,
  onDismiss,
  accessibilityLabel,
  layout: toastLayout = 'overlay',
  testID,
}: ToastProps): ReactNode {
  const dismissed = useRef(false);

  const dismiss = useCallback(() => {
    if (dismissed.current) return;
    dismissed.current = true;
    onDismiss();
  }, [onDismiss]);

  useEffect(() => {
    const timer = setTimeout(dismiss, duration.toastDismiss);
    return () => clearTimeout(timer);
  }, [dismiss]);

  return (
    <View
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      style={
        toastLayout === 'overlay'
          ? { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 }
          : { alignSelf: 'stretch' }
      }
      {...(testID !== undefined ? { testID } : {})}
    >
      <View style={{ marginTop: layout.itemGap, marginHorizontal: layout.gutterMobile }}>
        <Pressable
          accessibilityLabel={accessibilityLabel}
          onPress={dismiss}
          style={{ alignSelf: 'stretch' }}
        >
          <Card level="overlay">{children}</Card>
        </Pressable>
      </View>
    </View>
  );
}
