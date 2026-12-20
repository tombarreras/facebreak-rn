// The choice dialog (007 contracts/settings-ui.md § Dialogs, A-27): native's ListPreference dialog,
// a modal list of radio rows. Tapping a row saves it (FR-023) and closes; Cancel and the system back
// close without a change. Labels are translated; the stored values stay keys (FR-004).
import { useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

export interface ChoiceOption {
  readonly key: string;
  readonly label: string;
}

export interface ChoiceDialogProps {
  readonly title: string;
  readonly options: readonly ChoiceOption[];
  readonly selected: string;
  readonly cancelLabel: string;
  /** Called with the chosen key; the caller closes the dialog. */
  readonly onSelect: (key: string) => void;
  readonly onCancel: () => void;
}

export function ChoiceDialog({ title, options, selected, cancelLabel, onSelect, onCancel }: ChoiceDialogProps) {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => subscription.remove();
  }, [onCancel]);
  return (
    <View style={styles.scrim}>
      <View testID="settings-dialog" accessibilityViewIsModal style={styles.dialog}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <ScrollView style={styles.list}>
          {options.map((option) => {
            const isSelected = option.key === selected;
            return (
              <Pressable
                key={option.key}
                testID={`settings-option-${option.key}`}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: isSelected, checked: isSelected }}
                onPress={() => onSelect(option.key)}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}
              >
                <View style={[styles.radio, isSelected && styles.radioOn]} />
                <Text style={styles.optionText}>{option.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.actions}>
          <Pressable testID="settings-dialog-cancel" accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={onCancel} style={styles.action}>
            <Text style={styles.actionText}>{cancelLabel}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export const dialogStyles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '90%', backgroundColor: '#222222', borderRadius: 12, paddingTop: 20, paddingBottom: 8 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '600', paddingHorizontal: 20, paddingBottom: 12 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 8, gap: 8 },
  action: { minHeight: 48, minWidth: 64, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#80CBC4', fontSize: 16, fontWeight: '600' },
});

const styles = StyleSheet.create({
  ...dialogStyles,
  list: { flexGrow: 0 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 16 },
  pressed: { backgroundColor: '#333333' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#BBBBBB' },
  radioOn: { borderColor: '#80CBC4', backgroundColor: '#80CBC4' },
  optionText: { color: '#FFFFFF', fontSize: 16, flexShrink: 1 },
});
