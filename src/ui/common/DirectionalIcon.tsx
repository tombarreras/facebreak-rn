// An icon that points along the reading direction (008 FR-016; contracts/platform-and-ui.md): back
// arrows and chevrons flip horizontally in a right-to-left language. Camera, gallery, crown, share,
// status and settings-gear icons are never wrapped in it.
import type { Direction } from '@facebreak/core';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLocalization } from '../localization/use-localization';

export interface DirectionalIconProps {
  readonly children: ReactNode;
  /** The direction to follow; default the app language's. */
  readonly direction?: Direction;
  readonly testID?: string;
}

export function DirectionalIcon({ children, direction, testID }: DirectionalIconProps) {
  const fromContext = useLocalization().direction;
  const rtl = (direction ?? fromContext) === 'rtl';
  return (
    <View testID={testID} style={rtl ? styles.flipped : undefined}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ flipped: { transform: [{ scaleX: -1 }] } });
