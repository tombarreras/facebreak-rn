// Test-only fake-store controls and diagnostics (006 contracts/test-launch.md § Hidden controls,
// § Diagnostics text; FR-031, FR-033). Hidden buttons fire the store's later events; the
// diagnostics show the store kind, the acknowledgement and query counts and the cached status.
// Production builds replace this module with src/testing-stub/fake-store-controls.tsx, which renders
// nothing. Counts and statuses only: never purchase data.
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FakeStoreControls as Controls, StoreSetup } from './fake-store';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const FAKE_STORE_CONTROLS_KIND = 'FACEBREAK_FAKE_STORE_CONTROLS';

/** `entitlement-cache` is re-read this often (the file changes after the controller writes it). */
export const CACHE_POLL_MS = 250;

const BUTTONS: readonly { readonly id: string; readonly label: string; readonly run: (controls: Controls) => void }[] = [
  { id: 'fake-store-pending-completes', label: 'pc', run: (c) => c.pendingCompletes() },
  { id: 'fake-store-pending-declined', label: 'pd', run: (c) => c.pendingDeclined() },
  { id: 'fake-store-revoke', label: 'rv', run: (c) => c.revoke() },
  { id: 'fake-store-online', label: 'on', run: (c) => c.online() },
  { id: 'fake-store-reset', label: 'rs', run: (c) => c.reset() },
];

const noSubscription = () => () => undefined;
const NO_COUNTS = { acks: 0, queries: 0 };

export interface FakeStoreControlsProps {
  readonly setup: Pick<StoreSetup, 'kind' | 'controls'>;
}

function Diagnostic({ id, value }: { id: string; value: string }) {
  return (
    <Text testID={id} style={styles.text}>
      {value}
    </Text>
  );
}

export function FakeStoreControls({ setup }: FakeStoreControlsProps) {
  const controls = setup.controls;
  const counts = useSyncExternalStore(controls?.subscribe ?? noSubscription, controls ? () => JSON.stringify(controls.counters()) : () => JSON.stringify(NO_COUNTS));
  const { acks, queries } = JSON.parse(counts) as typeof NO_COUNTS;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const timer = setInterval(tick, CACHE_POLL_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <View nativeID={FAKE_STORE_CONTROLS_KIND} style={styles.strip} pointerEvents="box-none">
      <Diagnostic id="store-kind" value={setup.kind === 'fake' ? 'fake' : 'real'} />
      <Diagnostic id="store-acks" value={String(acks)} />
      <Diagnostic id="store-queries" value={String(queries)} />
      <Diagnostic id="entitlement-cache" value={controls ? controls.cacheStatus() : 'none'} />
      {controls &&
        BUTTONS.map(({ id, label, run }) => (
          <Pressable key={id} testID={id} accessibilityRole="button" accessibilityLabel={id} onPress={() => run(controls)} style={styles.button}>
            <Text style={styles.text}>{label}</Text>
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: 'rgba(0,0,0,0.6)' },
  text: { color: '#FFFFFF', fontSize: 12 },
  button: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.2)' },
});
