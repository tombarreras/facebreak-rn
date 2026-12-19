// The camera-screen premium notice (006 contracts/premium-ui.md § Camera-screen notice; FR-009, FR-010,
// A-16, A-17): a pending purchase that failed, or premium that was lost (and whether FaceBreak
// switched to Age). Taken from the queue while the screen is focused, so a notice shows once, on
// whichever camera screen is in front; shown for 4 s and announced once, never blocking the screen.
import type { MainNotice, Messages, PremiumController } from '@facebreak/core';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

export const PREMIUM_NOTICE_VISIBLE_MS = 4000;

export interface PremiumNoticeSource {
  consumeNotice(): MainNotice | null;
  subscribe(listener: () => void): () => void;
}

/** The notice queue of the app services, or null without a premium controller. */
export function useNoticeSource(services: { readonly premium: PremiumController | null; consumeNotice(): MainNotice | null } | undefined): PremiumNoticeSource | null {
  return useMemo(() => {
    const premium = services?.premium;
    if (!services || !premium) return null;
    return { consumeNotice: () => services.consumeNotice(), subscribe: (listener) => premium.subscribe(listener) };
  }, [services]);
}

export function noticeId(notice: MainNotice): 'lost' | 'lost-switched' | 'pending-failed' {
  if (notice.kind === 'pending-failed') return 'pending-failed';
  return notice.switched ? 'lost-switched' : 'lost';
}

export function noticeText(notice: MainNotice, messages: Messages): string {
  if (notice.kind === 'pending-failed') return messages('premium.pending.failed');
  if (!notice.switched) return messages('premium.lost');
  return messages('premium.lost.switched').replace('{classifier}', messages('classifier.age'));
}

export interface PremiumNoticeBannerProps {
  readonly source: PremiumNoticeSource | null;
  /** Notices are taken only while the screen is in front (A-17). */
  readonly focused: boolean;
  readonly messages: Messages;
}

interface Shown {
  readonly notice: MainNotice;
  readonly seq: number;
}

export function PremiumNoticeBanner({ source, focused, messages }: PremiumNoticeBannerProps) {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    if (!source || !focused) return undefined;
    const take = () => {
      const notice = source.consumeNotice();
      if (notice) setShown((previous) => ({ notice, seq: (previous?.seq ?? 0) + 1 }));
    };
    take();
    return source.subscribe(take);
  }, [source, focused]);
  useEffect(() => {
    if (!shown) return undefined;
    AccessibilityInfo.announceForAccessibility(noticeText(shown.notice, messages));
    const hide = setTimeout(() => setShown((current) => (current === shown ? null : current)), PREMIUM_NOTICE_VISIBLE_MS);
    return () => clearTimeout(hide);
  }, [shown, messages]);
  if (!shown) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <View testID="premium-notice" style={styles.banner} accessibilityLiveRegion="polite">
        <Text testID={`premium-notice-${noticeId(shown.notice)}`} accessibilityRole="alert" style={styles.text}>
          {noticeText(shown.notice, messages)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', start: 16, end: 16, top: 64, alignItems: 'center' },
  banner: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.8)' },
  text: { color: '#FFFFFF', fontSize: 16, textAlign: 'center' },
});
