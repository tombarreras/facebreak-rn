// The in-app privacy notice (007 contracts/privacy.md § In-app screen; FR-040, SC-004). Rendered from
// the core's PRIVACY_NOTICE as native text: no fetch and no web view, so it is complete offline.
// "View online" opens the hosted policy in the browser; a failure to open (no browser) is ignored.
import type { Messages, PrivacyConfig } from '@facebreak/core';
import { fillPrivacyText, renderPrivacyNotice } from '@facebreak/core';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLocalization } from '../localization/use-localization';
import { ScreenHeader } from './ScreenHeader';

export interface PrivacyScreenProps {
  readonly messages: Messages;
  readonly config: PrivacyConfig;
  readonly onBack: () => void;
  /** Injectable for tests; defaults to React Native's Linking. */
  readonly openUrl?: (url: string) => Promise<unknown>;
  /** 008: the app language tag; default the resolved one. A non-English tag shows privacy.translationNote. */
  readonly tag?: string;
}

/** English and its regional variants need no translation note (008 contracts/strings.md). */
export function isEnglishTag(tag: string): boolean {
  return tag === 'en' || tag.startsWith('en-');
}

function openSafely(open: (url: string) => Promise<unknown>, url: string): void {
  try {
    open(url).catch(() => undefined);
  } catch {
    // No browser or mail app: nothing to do (contracts/privacy.md § In-app screen).
  }
}

export function PrivacyScreen({ messages, config, onBack, openUrl, tag }: PrivacyScreenProps) {
  const resolvedTag = useLocalization().tag;
  const showNote = !isEnglishTag(tag ?? resolvedTag);
  const open = openUrl ?? ((url: string) => Linking.openURL(url));
  const sections = renderPrivacyNotice(messages, config);
  return (
    <SafeAreaView testID="privacy-screen" style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <ScreenHeader backTestID="privacy-back" title={messages('privacy.title')} backLabel={messages('common.back')} onBack={onBack} />
      <ScrollView testID="privacy-notice" contentContainerStyle={styles.content}>
        {showNote && (
          <Text testID="privacy-translation-note" style={styles.note}>
            {messages('privacy.translationNote')}
          </Text>
        )}
        {sections.map((section) => (
          <View key={section.id} testID={`privacy-section-${section.id}`} style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>
              {section.heading}
            </Text>
            {section.body.map((text, index) => (
              <Text key={index} style={styles.body}>
                {text}
              </Text>
            ))}
            {section.id === 'contact' && (
              <Text testID="privacy-contact-email" accessibilityRole="link" style={styles.link} onPress={() => openSafely(open, `mailto:${config.contactEmail}`)}>
                {config.contactEmail}
              </Text>
            )}
          </View>
        ))}
        <Text testID="privacy-updated" style={styles.updated}>
          {fillPrivacyText(messages('privacy.updated'), config)}
        </Text>
        <Pressable testID="privacy-view-online" accessibilityRole="link" accessibilityLabel={messages('privacy.viewOnline')} onPress={() => openSafely(open, config.policyUrl)} style={styles.viewOnline}>
          <Text style={styles.link}>{messages('privacy.viewOnline')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212' },
  content: { padding: 16, paddingBottom: 32 },
  section: { marginBottom: 20 },
  heading: { color: '#FFFFFF', fontSize: 18, fontWeight: '600', marginBottom: 6 },
  body: { color: '#DDDDDD', fontSize: 16, lineHeight: 22 },
  note: { color: '#BBBBBB', fontSize: 14, fontStyle: 'italic', lineHeight: 20, marginBottom: 16 },
  link: { color: '#8AB4F8', fontSize: 16, textDecorationLine: 'underline', paddingVertical: 4 },
  updated: { color: '#AAAAAA', fontSize: 14, marginBottom: 12 },
  viewOnline: { minHeight: 44, justifyContent: 'center' },
});
