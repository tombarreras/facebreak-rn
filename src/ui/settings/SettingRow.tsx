// One Settings row (007 contracts/settings-ui.md § Layout; FR-018): a button (or switch) with its
// title, its summary and its current value. The value is also a separate text with its own test ID
// (`<row>-value`): iOS exposes nothing inside an accessible button to XCUITest (003 research A-24),
// so Maestro asserts the value there, while screen readers hear it as the row's value.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

export interface SettingRowProps {
  readonly testID: string;
  readonly title: string;
  readonly summary?: string;
  /** The current value as shown (a label, never a stored key). */
  readonly value?: string;
  readonly onPress: () => void;
}

export function SettingRow({ testID, title, summary, value, onPress }: SettingRowProps) {
  return (
    <View style={styles.row}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        {...(value !== undefined ? { accessibilityValue: { text: value } } : {})}
        {...(summary !== undefined ? { accessibilityHint: summary } : {})}
        onPress={onPress}
        style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
      >
        <Text style={styles.title}>{title}</Text>
        {summary !== undefined && <Text style={styles.summary}>{summary}</Text>}
      </Pressable>
      {value !== undefined && (
        <Text testID={`${testID}-value`} style={styles.value} pointerEvents="none">
          {value}
        </Text>
      )}
    </View>
  );
}

export interface SwitchRowProps {
  readonly testID: string;
  readonly title: string;
  readonly summary?: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}

/** A row whose control is a switch (`accessibilityRole="switch"`, FR-016, FR-018). */
export function SwitchRow({ testID, title, summary, value, onChange }: SwitchRowProps) {
  return (
    <View style={[styles.row, styles.switchRow]}>
      <View style={styles.switchText}>
        <Text style={styles.title}>{title}</Text>
        {summary !== undefined && <Text style={styles.summary}>{summary}</Text>}
      </View>
      <Switch
        testID={testID}
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityState={{ checked: value }}
        value={value}
        onValueChange={onChange}
      />
    </View>
  );
}

export function GroupHeader({ children, testID }: { readonly children: ReactNode; readonly testID?: string }) {
  return (
    <Text testID={testID} accessibilityRole="header" style={styles.header}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#333333' },
  pressable: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center' },
  pressed: { backgroundColor: '#1A1A1A' },
  title: { color: '#FFFFFF', fontSize: 17 },
  summary: { color: '#BBBBBB', fontSize: 14, marginTop: 2 },
  value: { color: '#80CBC4', fontSize: 15, paddingHorizontal: 16, paddingBottom: 12, marginTop: -8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: 56, gap: 12 },
  switchText: { flex: 1 },
  header: { color: '#80CBC4', fontSize: 14, fontWeight: '700', paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 },
});
