// About FaceBreak (007 contracts/settings-ui.md § About; FR-060, FR-061): the app name, the installed
// version and build number (expo-application, A-15), the entertainment disclaimer (003's two framing
// lines, in 003's order), and links to the privacy notice and the licences.
import type { Messages } from '@facebreak/core';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from './ScreenHeader';
import { SettingRow } from './SettingRow';

export const APP_NAME = 'FaceBreak';

export interface AboutScreenProps {
  readonly messages: Messages;
  /** expo-application's nativeApplicationVersion and nativeBuildVersion (null off-device). */
  readonly version: string | null;
  readonly build: string | null;
  readonly onBack: () => void;
  readonly onOpenPrivacy: () => void;
  readonly onOpenLicenses: () => void;
}

/** "Version 1.0.0 (55)" (data-model.md § AboutInfo). */
export function versionText(messages: Messages, version: string | null, build: string | null): string {
  return messages('about.version')
    .replace('{version}', version ?? '?')
    .replace('{build}', build ?? '?');
}

export function AboutScreen({ messages, version, build, onBack, onOpenPrivacy, onOpenLicenses }: AboutScreenProps) {
  return (
    <SafeAreaView testID="about-screen" style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <ScreenHeader backTestID="about-back" title={messages('settings.about.title')} backLabel={messages('common.back')} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <Text testID="about-app-name" accessibilityRole="header" style={styles.name}>
            {APP_NAME}
          </Text>
          <Text testID="about-version" style={styles.version}>
            {versionText(messages, version, build)}
          </Text>
          <View testID="about-disclaimer" style={styles.disclaimer}>
            <Text testID="about-disclaimer-entertainment" style={styles.line}>
              {messages('framing.entertainment')}
            </Text>
            <Text testID="about-disclaimer-ancestry" style={styles.line}>
              {messages('framing.ancestry')}
            </Text>
          </View>
        </View>
        <SettingRow testID="about-privacy" title={messages('settings.privacy.title')} onPress={onOpenPrivacy} />
        <SettingRow testID="about-licenses" title={messages('settings.licenses.title')} summary={messages('settings.licenses.summary')} onPress={onOpenLicenses} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212' },
  content: { paddingBottom: 32 },
  intro: { padding: 16 },
  name: { color: '#FFFFFF', fontSize: 28, fontWeight: '700' },
  version: { color: '#CCCCCC', fontSize: 16, marginTop: 4 },
  disclaimer: { marginTop: 16 },
  line: { color: '#DDDDDD', fontSize: 16, lineHeight: 22, marginTop: 4 },
});
