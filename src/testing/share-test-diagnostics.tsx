// Test-only share diagnostics (005 contracts/test-launch.md § Share diagnostics; FR-024, FR-028).
// Part of the recording-share-target surface (its marker is in recording-share-target.ts).
// Production builds replace this module with src/testing-stub/share-test-diagnostics.tsx, which
// renders nothing. Counts and times only: never image data or result text.
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { ShareServices } from '../ui/share/share-services';
import { EMPTY_SHARE_RECORD } from './recording-share-target';

/** `share-files` is re-read this often, so deletes after a failure show without another render. */
export const SHARE_FILES_POLL_MS = 250;

const noSubscription = () => () => {};

function Diagnostic({ id, value }: { id: string; value: string }) {
  return (
    <Text testID={id} style={styles.text}>
      {value}
    </Text>
  );
}

export function ShareTestDiagnostics({ services }: { services: ShareServices }) {
  const { recorder, interactions, files } = services;
  const record = useSyncExternalStore(recorder?.subscribe ?? noSubscription, recorder ? recorder.getSnapshot : () => EMPTY_SHARE_RECORD);
  const interactionCount = useSyncExternalStore(interactions.subscribe, interactions.get);
  // The folder is re-read on every render and on a timer (deletes happen after the recorder updates).
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const timer = setInterval(tick, SHARE_FILES_POLL_MS);
    return () => clearInterval(timer);
  }, []);
  const fileCount = files.count();
  return (
    <View style={styles.strip}>
      <Diagnostic id="share-count" value={String(record.count)} />
      <Diagnostic id="share-attachments" value={record.attachments} />
      <Diagnostic id="share-outcome" value={record.outcome} />
      <Diagnostic id="share-files" value={String(fileCount)} />
      <Diagnostic id="share-frame-match" value={record.frameMatch} />
      <Diagnostic id="share-interactions" value={String(interactionCount)} />
      <Diagnostic id="share-last-ms" value={record.lastMs === null ? '-' : String(record.lastMs)} />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: 'rgba(0,0,0,0.6)' },
  text: { color: '#FFFFFF', fontSize: 12 },
});
