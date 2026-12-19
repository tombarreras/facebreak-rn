// The premium status indicator (006 contracts/premium-ui.md § Status indicator; FR-020, FR-035): the
// native app's toolbar icon, in the live screen's top start corner. Three states only (no
// "checking"); the label follows the status with no separate announcement; a tap opens Premium.
import type { EntitlementStatusSource, Messages } from '@facebreak/core';
import { indicatorView } from '@facebreak/core';
import type { ImageSourcePropType } from 'react-native';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useCallback, useSyncExternalStore } from 'react';

/** research A-18: the native app's drawables (mdpi → @1x, xhdpi → @2x, xxhdpi → @3x). */
export const PREMIUM_ICONS: Readonly<Record<'free' | 'pending' | 'premium', ImageSourcePropType>> = {
  free: require('../../../assets/images/premium/ic_free.png') as ImageSourcePropType,
  pending: require('../../../assets/images/premium/ic_premium_pending.png') as ImageSourcePropType,
  premium: require('../../../assets/images/premium/ic_premium.png') as ImageSourcePropType,
};

export interface PremiumIndicatorProps {
  readonly source: EntitlementStatusSource;
  readonly messages: Messages;
  /** Opens the Premium screen with no requested classifier (FR-020). */
  readonly onPress: () => void;
}

export function PremiumIndicator({ source, messages, onPress }: PremiumIndicatorProps) {
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source]);
  const status = useSyncExternalStore(subscribe, () => source.get());
  const view = indicatorView({ status });
  // The status image is a sibling of the button, not its child: iOS exposes no element inside an
  // accessible button to XCUITest (003 research A-24), and Maestro asserts the state by its test ID.
  return (
    <View style={styles.target}>
      <Pressable testID="premium-indicator" accessibilityRole="button" accessibilityLabel={messages(view.labelKey)} onPress={onPress} style={styles.button} />
      <View style={styles.iconBox} pointerEvents="none">
        <Image testID={`premium-indicator-${view.icon}`} source={PREMIUM_ICONS[view.icon]} style={styles.icon} accessibilityIgnoresInvertColors />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  target: { width: 44, height: 44 },
  button: { minWidth: 44, minHeight: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.35)' },
  iconBox: { position: 'absolute', top: 0, start: 0, end: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 24, height: 24 },
});
