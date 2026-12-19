// The number dialog (007 contracts/settings-ui.md § Dialogs, A-27; FR-016a, FR-017): native's
// EditTextPreference, a text field with Cancel and OK. OK parses with the locale's separator in the
// core; a refusal keeps the dialog open, shows the setting's range message, announces it once and
// keeps the previous value; success saves and closes. Cancel and the system back discard the text.
import type { Messages, NumberSettingName } from '@facebreak/core';
import { formatNumberSetting, parseNumberSetting } from '@facebreak/core';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { announce as announceDefault } from '../live/use-announcements';
import { dialogStyles } from './ChoiceDialog';

export const NUMBER_ERROR_KEYS = { boxLineWidth: 'settings.boxLineWidth.invalid', analysisTime: 'settings.analysisTime.invalid' } as const;

export interface NumberDialogProps {
  readonly name: NumberSettingName;
  readonly title: string;
  readonly message?: string;
  readonly value: number;
  readonly decimalSeparator: string;
  readonly messages: Messages;
  readonly onSave: (value: number) => void;
  readonly onCancel: () => void;
  /** 002's announcement helper (FR-042); injectable for tests. */
  readonly announce?: (text: string) => void;
}

export function NumberDialog({ name, title, message, value, decimalSeparator, messages, onSave, onCancel, announce = announceDefault }: NumberDialogProps) {
  const [text, setText] = useState(() => formatNumberSetting(value, decimalSeparator));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => subscription.remove();
  }, [onCancel]);

  const confirm = () => {
    const parsed = parseNumberSetting(name, text, decimalSeparator);
    if (parsed.ok) {
      onSave(parsed.value);
      return;
    }
    const errorText = messages(NUMBER_ERROR_KEYS[name]);
    setError(errorText);
    // FR-017: announced once per refusal.
    announce(errorText);
  };

  return (
    // Near the top, so the keyboard never covers OK (it opens with the dialog).
    <View style={[dialogStyles.scrim, styles.top]}>
      <View testID="settings-dialog" accessibilityViewIsModal style={dialogStyles.dialog}>
        <Text accessibilityRole="header" style={dialogStyles.title}>
          {title}
        </Text>
        {message !== undefined && <Text style={styles.message}>{message}</Text>}
        <TextInput
          testID="settings-number-input"
          accessibilityLabel={title}
          value={text}
          onChangeText={(next) => {
            setText(next);
            setError(null);
          }}
          keyboardType={name === 'analysisTime' ? 'number-pad' : 'decimal-pad'}
          selectTextOnFocus
          autoFocus
          onSubmitEditing={confirm}
          style={styles.input}
        />
        {/* No live region: announce() in confirm() is the one announcement (FR-017); a live region would repeat it. */}
        {error !== null && (
          <Text testID="settings-number-error" accessibilityLiveRegion="none" style={styles.error}>
            {error}
          </Text>
        )}
        <View style={dialogStyles.actions}>
          <Pressable
            testID="settings-number-cancel"
            accessibilityRole="button"
            accessibilityLabel={messages('settings.dialog.cancel')}
            onPress={onCancel}
            style={dialogStyles.action}
          >
            <Text style={dialogStyles.actionText}>{messages('settings.dialog.cancel')}</Text>
          </Pressable>
          <Pressable testID="settings-number-ok" accessibilityRole="button" accessibilityLabel={messages('settings.dialog.ok')} onPress={confirm} style={dialogStyles.action}>
            <Text style={dialogStyles.actionText}>{messages('settings.dialog.ok')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { justifyContent: 'flex-start', paddingTop: 72 },
  message: { color: '#BBBBBB', fontSize: 14, paddingHorizontal: 20, paddingBottom: 12 },
  input: { marginHorizontal: 20, minHeight: 48, borderBottomWidth: 2, borderBottomColor: '#80CBC4', color: '#FFFFFF', fontSize: 18 },
  error: { color: '#FF8A80', fontSize: 14, paddingHorizontal: 20, paddingTop: 8 },
});
