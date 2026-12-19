// The Settings entry point (007 contracts/settings-ui.md § Entry points; FR-001, SC-008, A-26): a
// gear in the top end corner of the live and still screens. MaterialIcons comes from
// @expo/vector-icons (Apache-2.0, listed with the open-source licences, A-22).
import type { Messages } from '@facebreak/core';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet } from 'react-native';

export interface SettingsButtonProps {
  readonly messages: Messages;
  readonly onPress: () => void;
}

export function SettingsButton({ messages, onPress }: SettingsButtonProps) {
  return (
    <Pressable testID="settings-button" accessibilityRole="button" accessibilityLabel={messages('settings.open')} onPress={onPress} style={styles.button}>
      <MaterialIcons name="settings" size={24} color="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: 44, minHeight: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
});
