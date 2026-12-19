// One licence entry (007 contracts/settings-ui.md § Licenses list; FR-054): name, version, licence,
// the full selectable text and, when the entry has one, a link opened in the system browser.
import type { LicenceEntry, Messages } from '@facebreak/core';
import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from './ScreenHeader';

export interface LicenseDetailScreenProps {
  readonly entry: LicenceEntry | undefined;
  readonly messages: Messages;
  readonly onBack: () => void;
  /** Injectable for tests; defaults to React Native's Linking. */
  readonly openUrl?: (url: string) => Promise<unknown>;
}

export function LicenseDetailScreen({ entry, messages, onBack, openUrl }: LicenseDetailScreenProps) {
  const open = openUrl ?? ((url: string) => Linking.openURL(url));
  const openLink = (url: string) => {
    try {
      open(url).catch(() => undefined);
    } catch {
      // No browser: nothing to do.
    }
  };
  return (
    <SafeAreaView testID="license-detail-screen" style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <ScreenHeader backTestID="license-back" title={entry?.name ?? messages('settings.licenses.title')} backLabel={messages('common.back')} onBack={onBack} />
      {entry !== undefined && (
        <ScrollView contentContainerStyle={styles.content}>
          <Text testID="license-detail-name" style={styles.name}>
            {entry.name}
          </Text>
          {entry.version !== null && (
            <Text testID="license-detail-version" style={styles.meta}>
              {messages('licenses.version').replace('{version}', entry.version)}
            </Text>
          )}
          <Text testID="license-detail-licence" style={styles.meta}>
            {entry.licence}
          </Text>
          {entry.url !== null && (
            <Pressable testID="license-detail-link" accessibilityRole="link" accessibilityLabel={messages('licenses.viewSource')} onPress={() => openLink(entry.url ?? '')} style={styles.linkRow}>
              <Text style={styles.link}>{messages('licenses.viewSource')}</Text>
            </Pressable>
          )}
          <Text testID="license-detail-text" selectable style={styles.text}>
            {entry.text}
          </Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212' },
  content: { padding: 16, paddingBottom: 32 },
  name: { color: '#FFFFFF', fontSize: 20, fontWeight: '600' },
  meta: { color: '#CCCCCC', fontSize: 15, marginTop: 4 },
  linkRow: { minHeight: 44, justifyContent: 'center' },
  link: { color: '#8AB4F8', fontSize: 16, textDecorationLine: 'underline' },
  text: { color: '#DDDDDD', fontSize: 13, marginTop: 16, fontFamily: 'monospace' },
});
