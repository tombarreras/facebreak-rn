// Shown instead of a blank screen when the frame source fails (US3 AC3). testID
// `frame-source-error` contains the error code and the fixture ID (contracts/test-build-launch.md).
import type { FrameSourceError } from '@facebreak/core';
import { StyleSheet, Text, View } from 'react-native';

export function FrameSourceErrorScreen({ error }: { readonly error: FrameSourceError }) {
  const fixture = error.fixtureId ? ` (fixture ${error.fixtureId})` : '';
  return (
    <View style={styles.root}>
      <Text testID="frame-source-error" style={styles.text}>
        {`${error.code}${fixture}: ${error.message}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  text: { fontSize: 16, textAlign: 'center' },
});
