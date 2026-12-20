// Test-only review diagnostics and control (007 contracts/test-launch.md § Hidden controls; FR-075,
// A-25): `review-requests` (how many times the fake review service was asked), `review-streak` and
// `test-review-advance-hour` (+60 minutes on the fake clock). Production builds replace this module
// with src/testing-stub/review-test-controls.tsx, which renders nothing.
import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const REVIEW_TEST_CONTROLS_KIND = 'FACEBREAK_REVIEW_TEST_CONTROLS';

export const ADVANCE_MS = 60 * 60_000;

export interface ReviewTestHooks {
  requests(): number;
  advance(ms: number): void;
  subscribe(listener: () => void): () => void;
}

export interface ReviewStreakSource {
  readonly streak: number;
  subscribe(listener: () => void): () => void;
}

export interface ReviewTestControlsProps {
  readonly fake: ReviewTestHooks | null;
  readonly trigger: ReviewStreakSource;
}

const noSubscription = () => () => undefined;

export function ReviewTestControls({ fake, trigger }: ReviewTestControlsProps) {
  const requests = useSyncExternalStore(fake ? (l: () => void) => fake.subscribe(l) : noSubscription, () => (fake ? fake.requests() : 0));
  const streak = useSyncExternalStore((l: () => void) => trigger.subscribe(l), () => trigger.streak);
  if (!fake) return null;
  return (
    <View nativeID={REVIEW_TEST_CONTROLS_KIND} style={styles.strip} pointerEvents="box-none">
      <Text testID="review-requests" style={styles.text}>
        {String(requests)}
      </Text>
      <Text testID="review-streak" style={styles.text}>
        {String(streak)}
      </Text>
      <Pressable testID="test-review-advance-hour" accessibilityRole="button" accessibilityLabel="test-review-advance-hour" onPress={() => fake.advance(ADVANCE_MS)} style={styles.button}>
        <Text style={styles.text}>+1h</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: 'rgba(0,0,0,0.6)' },
  text: { color: '#FFFFFF', fontSize: 12 },
  button: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.2)' },
});
