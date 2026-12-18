// The root layout: Gesture Handler's root view (004 research §5) around the stack, and the cold-start
// sweep of the still screen's working copies and the picker's copies (FR-022) before any route renders.
import { Stack } from 'expo-router';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { sweepOnColdStart } from '../src/ui/cold-start';

export default function RootLayout() {
  sweepOnColdStart();
  return (
    <GestureHandlerRootView style={styles.root}>
      <Stack screenOptions={{ headerShown: false }} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
