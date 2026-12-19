// Message keys and the Messages lookup (002 contracts/catalogue.md § Messages; 003
// contracts/strings.md). The display rules' strings and the classifier names are imported from the
// native resources (en-results.ts, es-results.ts); the rest are this app's own. 008 adds locales
// behind the same function and keeps the keys.
import type { ImportedKey } from './en-results.ts';
import { EN_RESULTS } from './en-results.ts';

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
  'privacy.network.body',
  'privacy.stored.heading',
  'privacy.stored.body',
  'privacy.permissions.heading',
  'privacy.permissions.body',
  'privacy.contact.heading',
  'privacy.contact.body',
  'privacy.viewOnline',
  'privacy.updated',
] as const;

export type AppMessageKey = (typeof APP_MESSAGE_KEYS)[number];

/** `classifier.<id>` names and `result.<native resource name>` strings (contracts/strings.md § Keys). */
export type { ImportedKey };

export type MessageKey = AppMessageKey | ImportedKey;

/** Every key, the app's own first, then the imported ones in key order. */
export const MESSAGE_KEYS: readonly MessageKey[] = [...APP_MESSAGE_KEYS, ...(Object.keys(EN_RESULTS) as ImportedKey[])];

/** Returns the localized text of a key. */
export type Messages = (key: MessageKey) => string;

export type MessageTable = Readonly<Record<MessageKey, string>>;

/** The app's locales with display strings in 003 (data-model.md AppLocale); 008 widens it. */
export type AppLocale = 'en' | 'es';

export const APP_LOCALES: readonly AppLocale[] = ['en', 'es'];

/**
 * A Messages function over one table; keys the table lacks come from `fallback` (English for
 * every other locale, research §7). A key in neither gives the key itself, so a gap is visible.
 */
export function createMessages(table: Partial<MessageTable>, fallback?: Partial<MessageTable>): Messages {
  return (key) => table[key] ?? fallback?.[key] ?? key;
}
