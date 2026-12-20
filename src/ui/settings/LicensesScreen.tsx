// Open source licenses (007 contracts/settings-ui.md § Licenses list; FR-050 to FR-052, FR-054): the
// bundled licence list, attributions first under "Credits", then "Open source components". Each row
// opens the entry's full text. Rendered from the generated file only: no network.
import type { LicenceEntry, LicenceList, Messages } from '@facebreak/core';
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from './ScreenHeader';

export interface LicensesScreenProps {
  readonly list: LicenceList;
  readonly messages: Messages;
  readonly onBack: () => void;
  readonly onOpen: (id: string) => void;
}

type Item = { readonly kind: 'header'; readonly key: string; readonly title: string } | { readonly kind: 'entry'; readonly key: string; readonly entry: LicenceEntry };

/** The credit line of an attribution (the first line of its text, FR-052). */
export function creditOf(entry: LicenceEntry): string {
  return entry.text.split('\n')[0]?.trim() ?? '';
}

/** What a row shows and announces: name and credit for attributions; name, version and licence otherwise. */
export function rowLines(entry: LicenceEntry, messages: Messages): { title: string; detail: string } {
  if (entry.source === 'asset') return { title: entry.name, detail: creditOf(entry) };
  const version = entry.version ? messages('licenses.version').replace('{version}', entry.version) : null;
  return { title: entry.name, detail: [version, entry.licence].filter((part): part is string => part !== null).join(' · ') };
}

export function licenceItems(list: LicenceList, messages: Messages): Item[] {
  const credits = list.entries.filter((e) => e.source === 'asset');
  const components = list.entries.filter((e) => e.source !== 'asset');
  return [
    { kind: 'header', key: 'licenses-header-credits', title: messages('licenses.credits') },
    ...credits.map((entry) => ({ kind: 'entry' as const, key: entry.id, entry })),
    { kind: 'header', key: 'licenses-header-components', title: messages('licenses.components') },
    ...components.map((entry) => ({ kind: 'entry' as const, key: entry.id, entry })),
  ];
}

export function LicensesScreen({ list, messages, onBack, onOpen }: LicensesScreenProps) {
  const items = useMemo(() => licenceItems(list, messages), [list, messages]);
  return (
    <SafeAreaView testID="licenses-screen" style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <ScreenHeader backTestID="licenses-back" title={messages('settings.licenses.title')} backLabel={messages('common.back')} onBack={onBack} />
      <FlatList
        testID="licenses-list"
        data={items}
        keyExtractor={(item) => item.key}
        initialNumToRender={20}
        renderItem={({ item }) => {
          if (item.kind === 'header') {
            return (
              <Text testID={item.key} accessibilityRole="header" style={styles.header}>
                {item.title}
              </Text>
            );
          }
          const { title, detail } = rowLines(item.entry, messages);
          return (
            <Pressable
              testID={`license-${item.entry.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${title}. ${detail}`}
              onPress={() => onOpen(item.entry.id)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.detail}>{detail}</Text>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212' },
  header: { color: '#8AB4F8', fontSize: 14, fontWeight: '600', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8, textTransform: 'uppercase' },
  row: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center' },
  pressed: { backgroundColor: '#1E1E1E' },
  title: { color: '#FFFFFF', fontSize: 16 },
  detail: { color: '#AAAAAA', fontSize: 14, marginTop: 2 },
});
