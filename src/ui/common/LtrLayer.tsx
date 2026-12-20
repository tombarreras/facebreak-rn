// The camera preview or still image and its face box are pictures, not text: they never mirror in a
// right-to-left language (008 FR-019, US2 AC4). This full-size layer lays its children out
// left-to-right whatever the app direction, so `left` positions stay on the picture's left.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

export function LtrLayer({ children, testID }: { readonly children: ReactNode; readonly testID?: string }) {
  return (
    <View testID={testID} style={styles.layer} pointerEvents="box-none">
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, direction: 'ltr' } });
