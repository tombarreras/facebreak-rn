// The share failure message (005 FR-023, A-12; contracts/share-ui.md § Failure banner): "Failed to
// share image", shown for 4 s above the bottom bar, announced once per failure, never blocking the
// screen. Keyed by the hook's failedNotice: each new failure shows it again; 0 shows nothing.
import type { Messages } from '@facebreak/core';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

export const SHARE_FAILED_VISIBLE_MS = 4000;

export interface ShareFailedBannerProps {
  /** Increments on each failure. */
  readonly notice: number;
  readonly messages: Messages;
}

export function ShareFailedBanner({ notice, messages }: ShareFailedBannerProps) {
  // The notice whose 4 s have run out; a newer failure shows the banner again.
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (notice === 0) return undefined;
    AccessibilityInfo.announceForAccessibility(messages('share.failed'));
    const hide = setTimeout(() => setExpired(notice), SHARE_FAILED_VISIBLE_MS);
    return () => clearTimeout(hide);
  }, [notice, messages]);
  if (notice === 0 || expired === notice) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={styles.banner} accessibilityLiveRegion="polite">
        <Text testID="share-failed" accessibilityRole="alert" style={styles.text}>
          {messages('share.failed')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', start: 16, end: 16, bottom: 16, alignItems: 'center' },
  banner: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.8)' },
  text: { color: '#FFFFFF', fontSize: 16, textAlign: 'center' },
});
