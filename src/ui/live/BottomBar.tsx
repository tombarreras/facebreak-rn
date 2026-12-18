// The bottom bar (FR-033, FR-034; inventory §2): fixed order, hidden entries collapse, 60 dp, black.
// 002 shows the classifier picker and, with two cameras, the lens switch (A-14). 004 adds the still
// screen's `live` entry and the Gallery and Take Picture actions, each with a screen-reader label.
import type { BottomBarEntry, Lens, MessageKey, Messages } from '@facebreak/core';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

type ActionId = 'live' | 'gallery' | 'take-picture' | 'share';

export interface BottomBarProps {
  readonly entries: readonly BottomBarEntry[];
  readonly picker: ReactNode;
  readonly lens: Lens | null;
  readonly messages: Messages;
  readonly onSwitchLens: () => void;
  /** Handlers of the action entries (004 live, gallery, take-picture; 005 share). */
  readonly actions?: Partial<Record<ActionId, () => void>>;
}

const ACTION_ICONS: Readonly<Record<ActionId, 'videocam' | 'photo-library' | 'camera' | 'share'>> = {
  live: 'videocam',
  gallery: 'photo-library',
  'take-picture': 'camera',
  share: 'share',
};

/** Screen-reader labels (004 contracts/still-screen.md § Bottom bar); share's arrives with 005. */
const ACTION_LABELS: Readonly<Partial<Record<ActionId, MessageKey>>> = {
  live: 'bar.live',
  gallery: 'bar.gallery',
  'take-picture': 'bar.takePicture',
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
          const label = ACTION_LABELS[entry.id];
          return (
            <Pressable
              key={entry.id}
              testID={`bar-${entry.id}`}
              accessibilityRole="button"
              {...(label !== undefined ? { accessibilityLabel: messages(label) } : {})}
              onPress={onPress}
              style={({ pressed }) => [styles.icon, pressed ? styles.pressed : null]}
            >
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
