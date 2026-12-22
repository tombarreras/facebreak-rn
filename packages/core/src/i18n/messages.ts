// Message keys and the Messages lookup (002 contracts/catalogue.md § Messages; 003
// contracts/strings.md). The display rules' strings and the classifier names are imported from the
// native resources (en-results.ts); the rest are this app's own. 008 adds every locale behind the
// same function (tables/, locales.ts) and optional params (message-format.ts).
import type { ImportedKey } from './en-results.ts';
import { EN_RESULTS } from './en-results.ts';
import type { LocaleTag } from './locale-data.ts';
import type { MessageParams } from './message-format.ts';
import { formatMessage, MessageParamError, MessageSyntaxError } from './message-format.ts';

/** The app's own keys (not imported from the native app). */
export const APP_MESSAGE_KEYS = [
  'live.noFace',
  'permission.explain.title',
  'permission.explain.body',
  'permission.explain.continue',
  'permission.denied.body',
  'permission.denied.gallery',
  'permission.denied.askAgain',
  'permission.blocked.body',
  'permission.blocked.openSettings',
  'camera.none',
  'camera.unavailable',
  'analysis.unavailable',
  'common.tryAgain',
  'picker.label',
  'picker.premium',
  'picker.hint',
  'lens.switch',
  'lens.front',
  'lens.back',
  'framing.entertainment',
  'framing.ancestry',
  // 004 contracts/still-screen.md § Strings
  'still.noFace',
  'still.openFailed',
  'still.loading',
  'still.cancel',
  'still.permission.close',
  'common.ok',
  'bar.live',
  'bar.gallery',
  'bar.takePicture',
  // 005 contracts/share-ui.md § Strings
  'bar.share',
  'share.header',
  'share.chooserTitle',
  'share.failed',
  // 006 contracts/premium-ui.md § Strings
  'premium.title',
  'premium.status.free',
  'premium.status.pending',
  'premium.status.premium',
  'premium.status.checking',
  'premium.description.free',
  'premium.description.pending',
  'premium.description.premium',
  'premium.product.name',
  'premium.product.description',
  'premium.price',
  'premium.price.unavailable',
  'premium.purchase',
  'premium.restore',
  'premium.back',
  'premium.disabled.premium',
  'premium.disabled.pending',
  'premium.disabled.unavailable',
  'premium.disabled.busy',
  'premium.outcome.success',
  'premium.outcome.pending',
  'premium.outcome.canceled',
  'premium.outcome.declined',
  'premium.outcome.error',
  'premium.outcome.alreadyOwned',
  'premium.outcome.unverified',
  'premium.outcome.unavailable',
  'premium.restore.found',
  'premium.restore.none',
  'premium.restore.unreachable',
  'premium.pending.failed',
  'premium.lost',
  'premium.lost.switched',
  'indicator.free',
  'indicator.pending',
  'indicator.premium',
  // 007 contracts/settings-ui.md § Strings and contracts/privacy.md § Notice structure
  'settings.title',
  'settings.open',
  'settings.group.display',
  'settings.group.detection',
  'settings.group.prediction',
  'settings.group.premium',
  'settings.group.privacy',
  'settings.group.about',
  'settings.boxLineWidth.title',
  'settings.boxLineWidth.summary',
  'settings.boxLineWidth.invalid',
  'settings.boxColor.title',
  'settings.boxColor.summary',
  'settings.fontColor.title',
  'settings.fontColor.summary',
  'settings.fontSize.title',
  'settings.fontSize.summary',
  'settings.performanceMode.title',
  'settings.performanceMode.summary',
  'settings.performanceMode.fast',
  'settings.performanceMode.accurate',
  'settings.analysisTime.title',
  'settings.analysisTime.summary',
  'settings.analysisTime.value',
  'settings.analysisTime.invalid',
  'settings.inAppReview.title',
  'settings.inAppReview.summary',
  'settings.privacy.title',
  'settings.licenses.title',
  'settings.licenses.summary',
  'settings.about.title',
  'settings.color.red',
  'settings.color.green',
  'settings.color.blue',
  'settings.color.yellow',
  'settings.color.black',
  'settings.color.white',
  'settings.color.darkGray',
  'settings.color.lightGray',
  'settings.color.cyan',
  'settings.color.magenta',
  'settings.color.transparent',
  'settings.fontSize.veryLarge',
  'settings.fontSize.large',
  'settings.fontSize.medium',
  'settings.fontSize.small',
  'settings.fontSize.verySmall',
  'settings.dialog.ok',
  'settings.dialog.cancel',
  'common.back',
  'about.version',
  'licenses.credits',
  'licenses.components',
  'licenses.version',
  'licenses.viewSource',
  'privacy.title',
  'privacy.onDevice.heading',
  'privacy.onDevice.body',
  'privacy.noTracking.heading',
  'privacy.noTracking.body',
  'privacy.network.heading',
  'privacy.network.mlkit',
  'privacy.network.body',
  'privacy.stored.heading',
  'privacy.stored.body',
  'privacy.permissions.heading',
  'privacy.permissions.body',
  'privacy.contact.heading',
  'privacy.contact.body',
  'privacy.viewOnline',
  'privacy.updated',
  // 008 contracts/strings.md § New keys: whole messages instead of concatenation (FR-005, FR-015).
  'result.age.single',
  'result.age.range',
  'picker.premiumLabel',
  'a11y.result',
  'a11y.lineSeparator',
  'permission.denied.bodyWithGallery',
  'permission.blocked.bodyWithGallery',
  'permission.ios.cameraUsage',
  'privacy.translationNote',
  'error.startup',
] as const;

export type AppMessageKey = (typeof APP_MESSAGE_KEYS)[number];

/** `classifier.<id>` names and `result.<native resource name>` strings (contracts/strings.md § Keys). */
export type { ImportedKey };

export type MessageKey = AppMessageKey | ImportedKey;

/** Every key, the app's own first, then the imported ones in key order. */
export const MESSAGE_KEYS: readonly MessageKey[] = [...APP_MESSAGE_KEYS, ...(Object.keys(EN_RESULTS) as ImportedKey[])];

export type MessageTable = Readonly<Record<MessageKey, string>>;

/** Named values for a message's placeholders (008 research §4). */
export type { MessageParams };

/**
 * Returns the localized text of a key (008 data-model.md `Localization.messages`). Without params the
 * stored text is returned as is (placeholders included, as 003-007 callers expect); with params the
 * message is formatted: numbers in the locale's digits, plurals by CLDR category, Latin text
 * isolated in right-to-left messages.
 */
export type Messages = (key: MessageKey, params?: MessageParams) => string;

/** The app's locales (data-model.md AppLocale): every shipped tag (008 widens 003's 'en' | 'es'). */
export type AppLocale = LocaleTag;

export interface MessagesOptions {
  /** Locale for numbers and plurals; default 'en'. */
  readonly formatLocale?: string;
  /** Paragraph direction of the messages, for bidi isolation of text params; default 'ltr'. */
  readonly direction?: 'ltr' | 'rtl';
  /**
   * true (default, tests and development): a missing param throws MessageParamError. false
   * (production): the placeholder text is left in place and the app never crashes.
   */
  readonly strict?: boolean;
}

/**
 * A Messages function over a chain of tables, first match wins (008 FR-009: active table → parent
 * table → English). The legacy form `createMessages(table, fallback)` is the two-table chain. A key
 * in no table gives the key itself; the `Record<AppMessageKey, string>` English table makes that
 * unreachable for typed keys. A message that does not parse falls back to the next table's text.
 */
export function createMessages(
  tables: Partial<MessageTable> | readonly Partial<MessageTable>[],
  fallbackOrOptions?: Partial<MessageTable> | MessagesOptions,
  maybeOptions?: MessagesOptions,
): Messages {
  const chain: Partial<MessageTable>[] = Array.isArray(tables) ? [...(tables as readonly Partial<MessageTable>[])] : [tables as Partial<MessageTable>];
  let options: MessagesOptions = maybeOptions ?? {};
  if (fallbackOrOptions !== undefined) {
    if (isOptions(fallbackOrOptions)) options = fallbackOrOptions;
    else chain.push(fallbackOrOptions);
  }
  const formatLocale = options.formatLocale ?? 'en';
  const direction = options.direction ?? 'ltr';
  const strict = options.strict ?? true;
  return (key, params) => {
    for (const table of chain) {
      const text = table[key];
      if (text === undefined) continue;
      if (params === undefined) return text;
      try {
        return formatMessage(text, params, formatLocale, direction);
      } catch (error) {
        if (error instanceof MessageParamError) {
          if (strict) throw error;
          return text;
        }
        if (error instanceof MessageSyntaxError) continue;
        throw error;
      }
    }
    return key;
  };
}

function isOptions(value: Partial<MessageTable> | MessagesOptions): value is MessagesOptions {
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((k) => k === 'formatLocale' || k === 'direction' || k === 'strict');
}
