// Placeholder main screen (FR-001) showing which frame source is active and how many frames it
// has delivered. The testIDs are a contract (contracts/test-build-launch.md).
import type { FrameSource } from '@facebreak/core';
import { StyleSheet, Text, View } from 'react-native';

import { FrameSourceErrorScreen } from './FrameSourceErrorScreen';
import { useFrameSource } from './use-frame-source';

export function MainScreen({ source }: { readonly source: FrameSource }) {
  const { frameCount, error } = useFrameSource(source);
  if (error) return <FrameSourceErrorScreen error={error} />;
  return (
    <View testID="main-screen" style={styles.root}>
      <Text style={styles.title}>FaceBreak</Text>
      <Text testID="frame-source-id" style={styles.line}>
        {source.id}
      </Text>
      <Text testID="frame-count" style={styles.line}>
        {String(frameCount)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 24, marginBottom: 16 },
  line: { fontSize: 16, marginTop: 8 },
});
