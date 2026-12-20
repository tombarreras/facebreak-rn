// The root layout: Gesture Handler's root view (004 research §5) around the stack, the cold-start
// sweep of the still screen's working copies and the picker's copies (FR-022) before any route
// renders, and 008's LocalizationProvider above every route (contracts/platform-and-ui.md).
import { Stack } from 'expo-router';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import { sweepOnColdStart } from '../src/ui/cold-start';
import { LocalizationProvider } from '../src/ui/localization/LocalizationProvider';

const readConfig = () => readLaunchConfig(appVariant());

export default function RootLayout() {
  sweepOnColdStart();
  return (
    <GestureHandlerRootView style={styles.root}>
      <LocalizationProvider readConfig={readConfig}>
        <Stack screenOptions={{ headerShown: false }} />
      </LocalizationProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
