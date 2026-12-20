// The top bar of the Settings screens (007 contracts/settings-ui.md § Routes): a Back control
// (`<screen>-back`) and the title. The system back gesture and button work as well (expo-router).
// 008 FR-016: the back arrow points along the reading direction (DirectionalIcon).
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DirectionalIcon } from '../common/DirectionalIcon';

export interface ScreenHeaderProps {
  readonly backTestID: string;
  readonly title: string;
  readonly backLabel: string;
  readonly onBack: () => void;
}

export function ScreenHeader({ backTestID, title, backLabel, onBack }: ScreenHeaderProps) {
  return (
    <View style={styles.bar}>
      <Pressable testID={backTestID} accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} hitSlop={8} style={styles.back}>
        <DirectionalIcon testID={`${backTestID}-icon`}>
          <MaterialIcons name="arrow-back" size={24} color="#FFFFFF" />
        </DirectionalIcon>
      </Pressable>
      <Text
        accessibilityRole="header"
        style={styles.title}
        // i18n-clip-ok: two lines fit every shipped title (pseudo-locale review, A-17); the screen body repeats the context
        numberOfLines={2}
      >
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#333333' },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#FFFFFF', fontSize: 20, fontWeight: '600', marginStart: 4 },
});
