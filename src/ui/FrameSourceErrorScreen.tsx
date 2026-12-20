// Shown instead of a blank screen when the frame source or the screen's startup fails (001 US3 AC3).
// The user sees only the catalogue message (008 FR-024); the error code and exception text go to the
// local developer log. Test and development builds, and any fixture error (fixtures exist only in test
// builds), add testID `frame-source-error` with the error code and the fixture ID (001
// contracts/test-build-launch.md), never the exception text.
import type { AppVariant, FrameSourceError } from '@facebreak/core';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { logDeveloperDetail } from '../adapters/dev-log';
import { appVariant } from '../config/variant';
import { useLocalization } from './localization/use-localization';

export interface FrameSourceErrorScreenProps {
  readonly error: FrameSourceError;
  readonly variant?: AppVariant;
}

export function FrameSourceErrorScreen({ error, variant = appVariant() }: FrameSourceErrorScreenProps) {
  const { messages } = useLocalization();
  useEffect(() => {
    logDeveloperDetail('startup', `${error.code}${error.fixtureId ? ` (fixture ${error.fixtureId})` : ''}: ${error.message}`);
  }, [error.code, error.fixtureId, error.message]);
  const diagnostic = error.fixtureId ? `${error.code} ${error.fixtureId}` : error.code;
  return (
    <View style={styles.root}>
      <Text testID="frame-source-message" accessibilityRole="alert" style={styles.text}>
        {messages('error.startup')}
      </Text>
      {(variant !== 'production' || error.fixtureId !== undefined) && (
        <Text testID="frame-source-error" style={styles.diagnostic}>
          {diagnostic}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  text: { fontSize: 16, textAlign: 'center' },
  diagnostic: { fontSize: 12, textAlign: 'center', marginTop: 12, color: '#888888' },
});
