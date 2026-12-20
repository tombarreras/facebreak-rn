// The Settings screen (007 contracts/settings-ui.md § Layout; FR-001 to FR-003, FR-016 to FR-018,
// FR-023, FR-030). A thin adapter: it renders the core's stored values with translated labels and
// calls SettingsController.set; every rule (defaults, validation, storage) lives in the core. No
// GDPR, consent, usage-data or personalised-ads entry exists in any build or locale (FR-003).
import type { ChoiceSettingName, EntitlementStatusSource, MessageKey, Messages, NumberSettingName, SettingName, SettingsValues } from '@facebreak/core';
import { formatNumberSetting, localizeDigits, SETTING_DEFINITIONS } from '@facebreak/core';
import type { ReactNode } from 'react';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceDialog } from './ChoiceDialog';
import { NumberDialog } from './NumberDialog';
import { ScreenHeader } from './ScreenHeader';
import { GroupHeader, SettingRow, SwitchRow } from './SettingRow';

/** What the screen reads and changes: 007's SettingsController. */
export interface SettingsStore {
  values(): SettingsValues;
  set<K extends SettingName>(name: K, value: SettingsValues[K]): void;
  subscribe(listener: () => void): () => void;
}

export interface SettingsScreenProps {
  readonly settings: SettingsStore;
  readonly messages: Messages;
  readonly decimalSeparator: string;
  /** 008: the locale whose digits the values use; absent → Latin digits. */
  readonly locale?: string;
  readonly onBack: () => void;
  readonly onOpenPrivacy: () => void;
  readonly onOpenLicenses: () => void;
  readonly onOpenAbout: () => void;
  /** 006: the Premium Status row (FR-030); absent → no row (tests of other groups). */
  readonly premiumStatus?: EntitlementStatusSource;
  readonly onOpenPremium?: () => void;
  /** 002's announcement helper, injectable for tests. */
  readonly announce?: (text: string) => void;
}

const CHOICE_LABEL_PREFIX: Readonly<Record<ChoiceSettingName, string>> = {
  boxColor: 'settings.color.',
  fontColor: 'settings.color.',
  fontSize: 'settings.fontSize.',
  performanceMode: 'settings.performanceMode.',
};

const ROW_IDS: Readonly<Record<SettingName, string>> = {
  boxLineWidth: 'settings-box-line-width',
  boxColor: 'settings-box-color',
  fontColor: 'settings-font-color',
  fontSize: 'settings-font-size',
  performanceMode: 'settings-performance-mode',
  analysisTime: 'settings-analysis-time',
  inAppReview: 'settings-in-app-review',
};

/** The translated label of a choice value (the stored value stays the key, FR-004). */
export function choiceLabel(name: ChoiceSettingName, key: string, messages: Messages): string {
  return messages(`${CHOICE_LABEL_PREFIX[name]}${key}` as MessageKey);
}

/**
 * The value a number row shows: "5", "7,5" on a comma locale, the locale's digits (008 FR-013) and
 * the plural "1 second"/"5 seconds" (008 FR-014, formatted by the messages' own locale).
 */
export function numberLabel(name: NumberSettingName, value: number, messages: Messages, decimalSeparator: string, locale?: string): string {
  if (name === 'analysisTime') return messages('settings.analysisTime.value', { n: value });
  const text = formatNumberSetting(value, decimalSeparator);
  return locale === undefined ? text : localizeDigits(text, locale);
}

const title = (name: SettingName, messages: Messages) => messages(`settings.${name}.title` as MessageKey);
const summary = (name: SettingName, messages: Messages) => messages(`settings.${name}.summary` as MessageKey);

type OpenDialog = { readonly kind: 'choice'; readonly name: ChoiceSettingName } | { readonly kind: 'number'; readonly name: NumberSettingName } | null;

function usePremiumStatus(source: EntitlementStatusSource | undefined) {
  const subscribe = useCallback((listener: () => void) => (source ? source.subscribe(listener) : () => undefined), [source]);
  return useSyncExternalStore(subscribe, () => source?.get() ?? null);
}

export function SettingsScreen(props: SettingsScreenProps) {
  const { settings, messages, decimalSeparator, locale, onBack, onOpenPrivacy, onOpenLicenses, onOpenAbout, premiumStatus, onOpenPremium, announce } = props;
  const subscribe = useCallback((listener: () => void) => settings.subscribe(listener), [settings]);
  const values = useSyncExternalStore(subscribe, () => settings.values());
  const status = usePremiumStatus(premiumStatus);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const close = useCallback(() => setDialog(null), []);

  const choiceRow = (name: ChoiceSettingName) => (
    <SettingRow
      testID={ROW_IDS[name]}
      title={title(name, messages)}
      summary={summary(name, messages)}
      value={choiceLabel(name, values[name], messages)}
      onPress={() => setDialog({ kind: 'choice', name })}
    />
  );
  const numberRow = (name: NumberSettingName) => (
    <SettingRow
      testID={ROW_IDS[name]}
      title={title(name, messages)}
      summary={summary(name, messages)}
      value={numberLabel(name, values[name], messages, decimalSeparator, locale)}
      onPress={() => setDialog({ kind: 'number', name })}
    />
  );

  let overlay: ReactNode = null;
  if (dialog?.kind === 'choice') {
    const { name } = dialog;
    const options = SETTING_DEFINITIONS[name].options.map((key) => ({ key, label: choiceLabel(name, key, messages) }));
    overlay = (
      <ChoiceDialog
        title={title(name, messages)}
        options={options}
        selected={values[name]}
        cancelLabel={messages('settings.dialog.cancel')}
        onSelect={(key) => {
          // A-10: the controller ignores the current value (no write, no event).
          settings.set(name, key as SettingsValues[typeof name]);
          close();
        }}
        onCancel={close}
      />
    );
  } else if (dialog?.kind === 'number') {
    const { name } = dialog;
    overlay = (
      <NumberDialog
        name={name}
        title={title(name, messages)}
        message={summary(name, messages)}
        value={values[name]}
        decimalSeparator={decimalSeparator}
        messages={messages}
        onSave={(value) => {
          settings.set(name, value);
          close();
        }}
        onCancel={close}
        {...(announce ? { announce } : {})}
      />
    );
  }

  return (
    <SafeAreaView testID="settings-screen" style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <ScreenHeader backTestID="settings-back" title={messages('settings.title')} backLabel={messages('common.back')} onBack={onBack} />
      <ScrollView testID="settings-list" contentContainerStyle={styles.content}>
        <GroupHeader testID="settings-group-display">{messages('settings.group.display')}</GroupHeader>
        {numberRow('boxLineWidth')}
        {choiceRow('boxColor')}
        {choiceRow('fontColor')}
        {choiceRow('fontSize')}
        <GroupHeader testID="settings-group-detection">{messages('settings.group.detection')}</GroupHeader>
        {choiceRow('performanceMode')}
        <GroupHeader testID="settings-group-prediction">{messages('settings.group.prediction')}</GroupHeader>
        {numberRow('analysisTime')}
        {status !== null && (
          <>
            <GroupHeader testID="settings-group-premium">{messages('settings.group.premium')}</GroupHeader>
            <SettingRow testID="settings-premium-status" title={messages('settings.group.premium')} value={messages(`premium.status.${status}`)} onPress={() => onOpenPremium?.()} />
          </>
        )}
        <GroupHeader testID="settings-group-privacy">{messages('settings.group.privacy')}</GroupHeader>
        <SwitchRow
          testID={ROW_IDS.inAppReview}
          title={title('inAppReview', messages)}
          summary={summary('inAppReview', messages)}
          value={values.inAppReview}
          onChange={(on) => settings.set('inAppReview', on)}
        />
        <SettingRow testID="settings-privacy" title={messages('settings.privacy.title')} onPress={onOpenPrivacy} />
        <GroupHeader testID="settings-group-about">{messages('settings.group.about')}</GroupHeader>
        <SettingRow testID="settings-licenses" title={messages('settings.licenses.title')} summary={messages('settings.licenses.summary')} onPress={onOpenLicenses} />
        <SettingRow testID="settings-about" title={messages('settings.about.title')} onPress={onOpenAbout} />
      </ScrollView>
      {overlay !== null && <View style={StyleSheet.absoluteFill}>{overlay}</View>}
    </SafeAreaView>
  );
}

export const screenStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212' },
  content: { paddingBottom: 32 },
});

const styles = screenStyles;
