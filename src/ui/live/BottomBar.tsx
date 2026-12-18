// The bottom bar (FR-033, FR-034; inventory §2): fixed order, hidden entries collapse, 60 dp, black.
// 002 shows the classifier picker and, with two cameras, the lens switch (A-14).
import type { BottomBarEntry, Lens, Messages } from '@facebreak/core';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

type ActionId = 'gallery' | 'take-picture' | 'share';

export interface BottomBarProps {
  readonly entries: readonly BottomBarEntry[];
  readonly picker: ReactNode;
  readonly lens: Lens | null;
  readonly messages: Messages;
  readonly onSwitchLens: () => void;
  /** Handlers of the entries later features add (004, 005). */
  readonly actions?: Partial<Record<ActionId, () => void>>;
}

const ACTION_ICONS: Readonly<Record<ActionId, 'photo-library' | 'camera' | 'share'>> = {
  gallery: 'photo-library',
  'take-picture': 'camera',
  share: 'share',
};

export function BottomBar({ entries, picker, lens, messages, onSwitchLens, actions = {} }: BottomBarProps) {
  return (
    <View testID="bottom-bar" style={styles.bar}>
      {entries
        .filter((entry) => entry.visible)
        .map((entry) => {
          if (entry.id === 'classifier-picker') {
            return (
              <View key={entry.id} style={styles.slot}>
                {picker}
              </View>
            );
          }
          if (entry.id === 'switch-lens') {
            return (
              <Pressable
                key={entry.id}
                testID="switch-lens"
                accessibilityRole="button"
                accessibilityLabel={messages('lens.switch')}
                accessibilityValue={{ text: messages(lens === 'back' ? 'lens.back' : 'lens.front') }}
                onPress={onSwitchLens}
                style={({ pressed }) => [styles.icon, pressed ? styles.pressed : null]}
              >
                <MaterialIcons name="cameraswitch" size={28} color="#FFFFFF" />
              </Pressable>
            );
          }
          const onPress = actions[entry.id];
          return (
            <Pressable key={entry.id} testID={`bar-${entry.id}`} accessibilityRole="button" onPress={onPress} style={styles.icon}>
              <MaterialIcons name={ACTION_ICONS[entry.id]} size={28} color="#FFFFFF" />
            </Pressable>
          );
        })}
    </View>
  );
}

export const BOTTOM_BAR_HEIGHT = 60;

const styles = StyleSheet.create({
  bar: { height: BOTTOM_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', backgroundColor: '#000000' },
  slot: { minHeight: 44, justifyContent: 'center' },
  icon: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
