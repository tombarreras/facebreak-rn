// The classifier picker (FR-027 to FR-029, FR-031): a button with the current classifier that opens
// an accessible list. Locked entries carry the premium marker; choosing one opens premium.
import type { PickerEntry } from '@facebreak/core';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

export interface ClassifierPickerProps {
  readonly entries: readonly PickerEntry[];
  /** "Classifier" */
  readonly label: string;
  /** What the button does, for screen readers. */
  readonly hint: string;
  readonly onChoose: (id: string) => void;
}

export function ClassifierPicker({ entries, label, hint, onChoose }: ClassifierPickerProps) {
  const [open, setOpen] = useState(false);
  const current = entries.find((e) => e.selected);
  const name = current?.name ?? '';
  return (
    <>
      <Pressable
        testID="classifier-picker"
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${current?.accessibilityLabel ?? name}`}
        accessibilityHint={hint}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}
      >
        <Text style={styles.buttonText} numberOfLines={1}>
          {name}
        </Text>
        <MaterialIcons name="arrow-drop-down" size={24} color="#FFFFFF" />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} supportedOrientations={['portrait', 'landscape']}>
        <Pressable testID="classifier-picker-backdrop" style={styles.backdrop} onPress={() => setOpen(false)} accessibilityElementsHidden importantForAccessibility="no">
          <View />
        </Pressable>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {label}
          </Text>
          {entries.map((entry) => (
            <Pressable
              key={entry.id}
              testID={`classifier-option-${entry.id}`}
              accessibilityRole="menuitem"
              accessibilityLabel={entry.accessibilityLabel}
              accessibilityState={{ selected: entry.selected }}
              onPress={() => {
                setOpen(false);
                onChoose(entry.id);
              }}
              style={({ pressed }) => [styles.option, entry.selected ? styles.selected : null, pressed ? styles.pressed : null]}
            >
              <Text style={styles.optionText}>{entry.name}</Text>
              {entry.selected && <MaterialIcons name="check" size={22} color="#FFFFFF" />}
            </Pressable>
          ))}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 44, maxWidth: 220, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  backdrop: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { position: 'absolute', start: 0, end: 0, bottom: 0, backgroundColor: '#1E1E1E', paddingBottom: 24, paddingTop: 8 },
  sheetTitle: { color: '#BBBBBB', fontSize: 14, paddingHorizontal: 20, paddingVertical: 8 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  selected: { backgroundColor: '#333333' },
  optionText: { color: '#FFFFFF', fontSize: 17 },
});
