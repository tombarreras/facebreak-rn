// A full-area message with an optional button: no camera, camera unavailable (FR-011; A-3, A-23).
import { Pressable, StyleSheet, Text, View } from 'react-native';

export interface MessageScreenProps {
  readonly testID: string;
  readonly title?: string;
  readonly message: string;
  readonly action?: { readonly testID: string; readonly label: string; readonly onPress: () => void; readonly disabled?: boolean };
}

export function MessageScreen({ testID, title, message, action }: MessageScreenProps) {
  return (
    <View style={styles.root}>
      {title !== undefined && (
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      )}
      <Text testID={testID} style={styles.message}>
        {message}
      </Text>
      {action && (
        <Pressable
          testID={action.testID}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: action.disabled === true }}
          disabled={action.disabled}
          onPress={action.onPress}
          style={({ pressed }) => [styles.button, pressed || action.disabled ? styles.pressed : null]}
        >
          <Text style={styles.buttonText}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#000000' },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  message: { color: '#FFFFFF', fontSize: 17, textAlign: 'center', lineHeight: 24 },
  button: { marginTop: 24, minHeight: 48, minWidth: 140, paddingHorizontal: 24, borderRadius: 24, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  buttonText: { color: '#000000', fontSize: 17, fontWeight: '600' },
});
