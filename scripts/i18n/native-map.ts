// The reviewed native → catalogue map (008 research §2, §3, A-7, A-20, A-23; data-model.md § Import
// mapping; contracts/strings.md § Native mapping summary). Every translatable name of the native
// res/values/strings.xml is classified here:
// - `key`: the native string is the value of a catalogue key (with `englishDiffers` when the
//   rewrite's English wording differs cosmetically; reviewed under "Delegated reviews");
// - `fragment`: part of a combined message (COMBINED), never a whole message;
// - `exclude`: `retired` (a native feature the rewrite dropped, FR-004) or `superseded` (a surface
//   the rewrite replaced with new, separately reviewed English, A-7).
// The display strings (`result.*`, `classifier.*`) map one to one, as 003 imported them: every
// `result.<name>` key of en-results.ts comes from the native name `<name>`.
import type { MessageKey } from '@facebreak/core';
import { EN_RESULTS } from '../../packages/core/src/i18n/en-results.ts';

export type NativeMapping =
  | { readonly kind: 'key'; readonly key: MessageKey; readonly englishDiffers?: string }
  | { readonly kind: 'fragment'; readonly usedBy: readonly MessageKey[]; readonly key?: MessageKey }
  | { readonly kind: 'exclude'; readonly reason: 'retired' | 'superseded'; readonly note: string };

/** Native classifier name resources → `classifier.<id>` keys (003 FR-002). */
export const CLASSIFIER_NAME_KEYS: Readonly<Record<string, MessageKey>> = {
  classifier_detect_ancestry: 'classifier.ancestry',
  classifier_detect_age: 'classifier.age',
  classifier_character: 'classifier.character',
  classifier_character_flaws: 'classifier.character-flaws',
  classifier_emotions: 'classifier.emotions',
  classifier_eye_color: 'classifier.eye-color',
  classifier_face_shape: 'classifier.face-shape',
  classifier_gender: 'classifier.gender',
  classifier_hair_color: 'classifier.hair-color',
  classifier_hair_style: 'classifier.hair-style',
  classifier_physical_features: 'classifier.physical-features',
};

/** The message key of a display-string resource name (003): `classifier.<id>` or `result.<name>`. */
export function messageKeyOf(name: string): string {
  return CLASSIFIER_NAME_KEYS[name] ?? `result.${name}`;
}

/**
 * Combined messages (research §3): key → template over `{native_fragment_name}` and runtime
 * placeholders. Native concatenated these with single spaces (AgeClassifierProcessor.kt:24-27,
 * ShareUtils.kt:38).
 */
export const COMBINED: Readonly<Partial<Record<MessageKey, string>>> = {
  'result.age.single': '{apparent_age} {age}',
  'result.age.range': '{apparent_age} {age} {years} ({min} {to} {max})',
  'share.header': '{classifier} {brought_to_you_by} {logo}',
};

const retired = (note: string): NativeMapping => ({ kind: 'exclude', reason: 'retired', note });
const superseded = (note: string): NativeMapping => ({ kind: 'exclude', reason: 'superseded', note });
const key = (k: MessageKey, englishDiffers?: string): NativeMapping => (englishDiffers ? { kind: 'key', key: k, englishDiffers } : { kind: 'key', key: k });

/** The non-display names (app chrome, settings, premium, retired and superseded surfaces). */
const APP_NAMES: Readonly<Record<string, NativeMapping>> = {
  // Fragments of combined messages (research §3). The age fragments stay result.* keys too, as 003
  // imported them (en-results.ts is unchanged).
  apparent_age: { kind: 'fragment', usedBy: ['result.age.single', 'result.age.range'], key: 'result.apparent_age' },
  years: { kind: 'fragment', usedBy: ['result.age.range'], key: 'result.years' },
  to: { kind: 'fragment', usedBy: ['result.age.range'], key: 'result.to' },
  brought_to_you_by: { kind: 'fragment', usedBy: ['share.header'] },

  // Mapped keys (A-23 review notes where the English differs).
  ok: key('common.ok'),
  menu_item_settings: key('settings.title'),
  switch_camera_view: key('lens.switch', 'native "Switch Camera View", rewrite "Switch camera": the same lens-toggle content description'),
  no_camera_detected_message: key('camera.none', 'native "No Camera Detected", rewrite "No camera detected": capitalisation only'),
  select_image_from_gallery: key('bar.gallery', 'native "Select Image From Gallery", rewrite "Choose a photo": same action on the same button'),
  take_picture: key('bar.takePicture', 'native "Take Picture", rewrite "Take a picture": article only'),
  share_results: key('bar.share', 'native "Share Results", rewrite "Share": same button, native names what is shared'),
  failed_to_share_image_exception: key('share.failed'),
  send_to_title: key('share.chooserTitle'),
  pref_category_face_detection: key('settings.group.detection'),
  pref_entry_values_color_red: key('settings.color.red'),
  pref_entry_values_color_green: key('settings.color.green'),
  pref_entry_values_color_blue: key('settings.color.blue'),
  pref_entry_values_color_yellow: key('settings.color.yellow'),
  pref_entry_values_color_black: key('settings.color.black'),
  pref_entry_values_color_white: key('settings.color.white'),
  pref_entry_values_color_dark_gray: key('settings.color.darkGray'),
  pref_entry_values_color_light_gray: key('settings.color.lightGray'),
  pref_entry_values_color_cyan: key('settings.color.cyan'),
  pref_entry_values_color_magenta: key('settings.color.magenta'),
  pref_entry_values_color_transparent: key('settings.color.transparent'),
  pref_entry_values_size_very_large: key('settings.fontSize.veryLarge'),
  pref_entry_values_size_large: key('settings.fontSize.large'),
  pref_entry_values_size_medium: key('settings.fontSize.medium'),
  pref_entry_values_size_small: key('settings.fontSize.small'),
  pref_entry_values_size_very_small: key('settings.fontSize.verySmall'),
  pref_title_face_detector_performance_mode: key('settings.performanceMode.title'),
  pref_entries_face_detector_performance_mode_fast: key('settings.performanceMode.fast'),
  pref_entries_face_detector_performance_mode_accurate: key('settings.performanceMode.accurate'),
  preference_rectangle_line_width_summary: key('settings.boxLineWidth.summary'),
  preference_rectangle_line_width_title: key('settings.boxLineWidth.title', 'native "Rectangle line width", rewrite "Box line width": same setting (007 A-23)'),
  preference_rectangle_color_title: key('settings.boxColor.title', 'native "Rectangle color", rewrite "Box color": same setting (007 A-23)'),
  preference_rectangle_color_summary: key('settings.boxColor.summary'),
  preference_text_color_summary: key('settings.fontColor.summary'),
  preference_text_color_title: key('settings.fontColor.title'),
  preference_font_size_title: key('settings.fontSize.title'),
  preference_font_size_summary: key('settings.fontSize.summary'),
  preference_analysis_time_dialog_message: key('settings.analysisTime.summary', 'native dialog message is the rewrite summary; "analyzing" spelling identical'),
  preference_analysis_time_title: key('settings.analysisTime.title'),
  preference_category_prediction: key('settings.group.prediction'),
  preference_licenses_title: key('settings.licenses.title', 'native "Open Source Licenses", rewrite "Open source licenses": capitalisation only'),
  preference_licenses_summary: key('settings.licenses.summary'),
  preference_licenses_close: key('still.permission.close', 'native "Close" on the licences dialog, rewrite "Close" on the photo-permission notice: same verb'),
  preference_performance_mode_summary: key('settings.performanceMode.summary'),
  preference_category_display: key('settings.group.display'),
  pref_category_privacy: key('settings.group.privacy'),
  pref_privacy_in_app_reviews_summary: key('settings.inAppReview.summary'),
  pref_privacy_in_app_reviews_title: key('settings.inAppReview.title'),
  preference_category_premium_status: key('settings.group.premium'),
  product_info_unavailable: key('premium.price.unavailable'),
  premium_status_you_are_using_the_free_version: key('premium.status.free'),
  premium_status_you_are_using_the_premium_version: key('premium.status.premium'),
  premium_status_your_premium_payment_is_pending: key('premium.status.pending'),
  premium_status_description_premium_customer: key('premium.description.premium'),
  purchase_premium_button_text: key('premium.purchase'),
  back_button_text: key('premium.back'),
  message_purchase_canceled: key('premium.outcome.canceled'),

  // Superseded: surfaces the rewrite replaced with new English (A-7).
  permission_camera_rationale: superseded('permission.explain.body (002) explains on-device analysis'),
  no_camera_permission: superseded('permission.denied.body / permission.blocked.body (002): the rewrite never exits'),
  no_camera_permission_detected: superseded('permission.denied.body (002)'),
  low_storage_error: superseded('no surface: the rewrite bundles its models'),
  toggle_turn_on: superseded('lens.front (002) "Front camera"; native translations say "front side" or, in ru, "turn on"'),
  toggle_turn_off: superseded('lens.back (002) "Back camera"; native translations say "back side" or, in ru, "turn off"'),
  name_camera_source_activity: superseded('activity label; no surface'),
  desc_camera_source_activity: superseded('activity description; no surface'),
  name_still_image_activity: superseded('activity label; no surface (A-7)'),
  desc_still_image_activity: superseded('activity description; no surface'),
  download_error: superseded('no surface: the rewrite downloads nothing'),
  start_over: superseded('no surface'),
  select_image: superseded('bar.gallery (mapped from select_image_from_gallery)'),
  pref_screen_title_live_preview: superseded('settings.title (mapped from menu_item_settings)'),
  pref_category_info: superseded('no surface'),
  pref_category_title_camera: superseded('no surface'),
  pref_title_segmentation_raw_size_mask: superseded('no surface (A-7)'),
  select_feature: superseded('picker.label (002) "Classifier"'),
  analyze_live_video: superseded('bar.live (004) "Live camera"'),
  live_video: superseded('bar.live (004) "Live camera"; native translations include "live broadcast"'),
  image_preview: superseded('no surface'),
  failed_to_launch_image_browser_exception: superseded('still.openFailed (004); exception toast'),
  failed_to_connect_to_camera_exception_message: superseded('camera.unavailable (002); exception toast'),
  failed_to_load_and_classify_image_exception: superseded('still.openFailed (004); exception toast'),
  failed_to_reset_image_exception: superseded('no surface; exception toast'),
  failed_to_start_live_preview_exception: superseded('camera.unavailable (002); exception toast'),
  new_picture_title: superseded('no surface'),
  from_camera_description: superseded('no surface'),
  select_picture_title: superseded('no surface'),
  preferences_title: superseded('settings.title (mapped from menu_item_settings)'),
  failed_to_update_image_preview_exception: superseded('no surface; exception toast'),
  failed_to_classify_displayed_image_exception: superseded('analysis.unavailable (002); exception toast'),
  image_process_is_null_exception: superseded('no surface; exception toast'),
  failed_to_create_image_processor_exception: superseded('analysis.unavailable (002); exception toast'),
  failed_to_show_preferences_exception: superseded('no surface; exception toast'),
  failed_to_start_camera_source_exception: superseded('camera.unavailable (002); exception toast (A-7)'),
  failed_to_initialize_camera_source_exception: superseded('analysis.unavailable (002); exception toast'),
  preference_rectangle_line_width_dialog_message: superseded('same text as preference_rectangle_line_width_summary, which maps settings.boxLineWidth.summary'),
  preference_analysis_time_summary: superseded('settings.analysisTime.summary uses the dialog message (007 A-23)'),
  preference_category_licenses: superseded('settings.group.about (007) holds the licences entry'),
  premium_status_description_upgrade_to_unlock_capabilities: superseded('premium.description.free (006) names the two premium classifiers'),
  premium_status_description_premium_pending: superseded('premium.description.pending (006); native names pay.google.com (A-7)'),
  preference_premium_status_title: superseded('same text as preference_category_premium_status, which maps settings.group.premium'),
  preference_premium_status_summary: superseded('no surface'),
  product_image_view: superseded('no surface'),
  free_or_premium_image_view_description: superseded('indicator.* (006)'),
  message_purchase_pending: superseded('premium.outcome.pending (006)'),
  message_premium_purchased: superseded('premium.outcome.success (006); native appends the order ID (A-7)'),
  failed_to_show_premium_status_dialog_exception: superseded('no surface; exception toast'),
  message_payment_declined: superseded('premium.outcome.declined (006) says what to do next'),
  message_purchase_invalid: superseded('premium.outcome.unverified (006)'),

  // Retired: dropped native features (FR-004, A-20), or strings no native code shows.
  failed_to_obtain_consent: retired('consent (ads) removed'),
  failed_to_load_consent_form: retired('consent (ads) removed'),
  pref_privacy_analytics_summary: retired('analytics removed'),
  pref_privacy_analytics_title: retired('analytics removed'),
  pref_privacy_personalized_ads_summary: retired('ads removed'),
  pref_privacy_personalized_ads_title: retired('ads removed'),
  pref_gdpr_title: retired('GDPR consent removed'),
  pref_gdpr_summary: retired('GDPR consent removed'),
  pref_gdpr_close: retired('GDPR consent removed'),
  message_usage_data_collection_enabled: retired('analytics removed'),
  message_usage_data_collection_disabled: retired('analytics removed'),
  message_personalized_ads_enabled: retired('ads removed'),
  message_personalized_ads_disabled: retired('ads removed'),
  message_current_settings: retired('consent summary toast removed'),
  physicalfeature_clear_complexion: retired('not referenced by any native code; never shown'),
  physicalfeature_clear_face: retired('not referenced by any native code; never shown'),
};

/** Every translatable native name → its mapping. */
export function buildNativeMap(displayKeys: readonly string[] = Object.keys(EN_RESULTS)): Readonly<Record<string, NativeMapping>> {
  const map: Record<string, NativeMapping> = {};
  for (const [name, k] of Object.entries(CLASSIFIER_NAME_KEYS)) map[name] = key(k);
  for (const k of displayKeys) if (k.startsWith('result.')) map[k.slice('result.'.length)] = key(k as MessageKey);
  for (const [name, mapping] of Object.entries(APP_NAMES)) map[name] = mapping;
  return map;
}

export const NATIVE_MAP: Readonly<Record<string, NativeMapping>> = buildNativeMap();

/** Native resource folder → shipped locale tag (research §5; contracts/import-and-records.md § Folder → tag). */
export const FOLDER_TAGS: Readonly<Record<string, string>> = {
  'values-ar': 'ar',
  'values-ar-rEG': 'ar-EG',
  'values-b+fil': 'fil',
  'values-b+pcm': 'pcm',
  'values-bg': 'bg',
  'values-bn': 'bn',
  'values-bs': 'bs',
  'values-ca': 'ca',
  'values-cs': 'cs',
  'values-de': 'de',
  'values-el': 'el',
  'values-en-rAU': 'en-AU',
  'values-en-rGB': 'en-GB',
  'values-en-rUS': 'en-US',
  'values-es': 'es',
  'values-et': 'et',
  'values-fa': 'fa',
  'values-fi': 'fi',
  'values-fr': 'fr',
  'values-ha': 'ha',
  'values-hi': 'hi',
  'values-hr': 'hr',
  'values-hu': 'hu',
  'values-in': 'id',
  'values-it': 'it',
  'values-iw': 'he',
  'values-ja': 'ja',
  'values-jv': 'jv',
  'values-ko': 'ko',
  'values-lt': 'lt',
  'values-lv': 'lv',
  'values-mt': 'mt',
  'values-nl': 'nl',
  'values-no': 'nb',
  'values-pl': 'pl',
  'values-pt': 'pt',
  'values-ro': 'ro',
  'values-ru': 'ru',
  'values-sk': 'sk',
  'values-so': 'so',
  'values-sq': 'sq',
  'values-sr': 'sr',
  'values-sv': 'sv',
  'values-sw': 'sw',
  'values-th': 'th',
  'values-tr': 'tr',
  'values-uk': 'uk',
  'values-ur': 'ur',
  'values-vi': 'vi',
  'values-zh': 'zh-Hant',
};

/** The tag of a native folder by the general rule (`values-ll`, `values-ll-rRR`, `values-b+ll`, legacy codes), or null. */
export function tagOfFolder(folder: string): string | null {
  const legacy: Record<string, string> = { in: 'id', iw: 'he', no: 'nb' };
  const match = /^values-(?:b\+([a-z]{2,3})|([a-z]{2,3})(?:-r([A-Z]{2}))?)$/.exec(folder);
  if (!match) return null;
  const language = match[1] ?? match[2] ?? '';
  const base = legacy[language] ?? language;
  if (language === 'zh' && !match[3]) return 'zh-Hant';
  return match[3] ? `${base}-${match[3]}` : base;
}

/** Tags derived by the import, not read from a folder. */
export const DERIVED_TAGS: readonly string[] = ['zh-Hans'];

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The 51 shipped tags: English, the native folders, zh-Hans; sorted (FR-002, A-8). */
export function shippedLocaleTags(folderTags: Readonly<Record<string, string>> = FOLDER_TAGS): string[] {
  return ['en', ...Object.values(folderTags), ...DERIVED_TAGS].sort(compare);
}

/** Parent of a regional tag (research §5): ar-EG → ar, en-* → en; null otherwise. */
export function parentOf(tag: string): string | null {
  if (tag === 'ar-EG') return 'ar';
  if (tag.startsWith('en-')) return 'en';
  return null;
}

export const RTL_LANGUAGES: readonly string[] = ['ar', 'fa', 'he', 'ur'];
