import { describe, expect, it } from '@jest/globals';

import { EN, EN_MESSAGES } from './en.ts';
import { EN_RESULTS } from './en-results.ts';
import { MESSAGE_TABLES, messagesFor } from './locales.ts';
import type { MessageKey } from './messages.ts';
import { APP_MESSAGE_KEYS, createMessages, MESSAGE_KEYS } from './messages.ts';

// 002 contracts/live-screen.md § Strings, as changed by 003 (picker.premium, framing.*).
// 007's keys are checked against SETTINGS_CONTRACT below.
type Keys007 = `settings.${string}` | `privacy.${string}` | `about.${string}` | `licenses.${string}` | 'common.back';
// 008's keys are checked against CONTRACT_008 below.
type Keys008 = 'result.age.single' | 'result.age.range' | 'picker.premiumLabel' | `a11y.${string}` | 'permission.denied.bodyWithGallery' | 'permission.blocked.bodyWithGallery' | 'permission.ios.cameraUsage' | 'error.startup';
const APP_CONTRACT: Record<Exclude<(typeof APP_MESSAGE_KEYS)[number], Keys007 | Keys008>, string> = {
  'live.noFace': 'No face detected',
  'permission.explain.title': 'Camera access',
  'permission.explain.body':
    'FaceBreak uses your camera to analyse faces live. The analysis happens on this device: images are never uploaded or stored.',
  'permission.explain.continue': 'Continue',
  'permission.denied.body': "Camera access is off, so live analysis can't run.",
  'permission.denied.gallery': 'You can still analyse photos from your gallery.',
  'permission.denied.askAgain': 'Ask again',
  'permission.blocked.body':
    "Camera access is off, so live analysis can't run. To turn it on, allow camera access for FaceBreak in Settings.",
  'permission.blocked.openSettings': 'Open settings',
  'camera.none': 'No camera detected',
  'camera.unavailable': 'Camera unavailable',
  'analysis.unavailable': 'Analysis unavailable',
  'common.tryAgain': 'Try again',
  'picker.label': 'Classifier',
  'picker.premium': 'premium',
  'picker.hint': 'Opens the list of classifiers',
  'lens.switch': 'Switch camera',
  'lens.front': 'Front camera',
  'lens.back': 'Back camera',
  'framing.entertainment': 'Just for fun! FaceBreak is astonishingly confident and not remotely scientific.',
  'framing.ancestry': 'A guess from a face, not a DNA test.',
  // 004 contracts/still-screen.md § Strings.
  'still.noFace': 'No face found. Try zooming in, or choose another photo.',
  'still.openFailed': "Couldn't open this image.",
  'still.loading': 'Opening photo…',
  'still.cancel': 'Cancel',
  'still.permission.close': 'Close',
  'common.ok': 'OK',
  'bar.live': 'Live camera',
  'bar.gallery': 'Choose a photo',
  'bar.takePicture': 'Take a picture',
  // 005 contracts/share-ui.md § Strings.
  'bar.share': 'Share',
  'share.header': '{classifier} prediction brought to you by {logo}',
  'share.chooserTitle': 'Send to…',
  'share.failed': 'Failed to share image',
  // 006 contracts/premium-ui.md § Strings.
  'premium.title': 'Premium',
  'premium.status.free': 'You are using the Free version',
  'premium.status.pending': 'Your Premium purchase is pending',
  'premium.status.premium': 'You are using the Premium version',
  'premium.status.checking': 'Checking your purchases…',
  'premium.description.free': 'Upgrade to unlock two phenomenal extra classifiers: Ancestry and Character Flaws!',
  'premium.description.pending': 'Great things await you, as soon as your payment or approval goes through!',
  'premium.description.premium': 'You are an elite patron, the best of the best of the best! Of the best!',
  'premium.product.name': 'FaceBreak Premium',
  'premium.product.description': 'Unlocks the Ancestry and Character Flaws classifiers. One purchase, yours to keep.',
  'premium.price': '{price} ({currency})',
  'premium.price.unavailable': 'Unavailable',
  'premium.purchase': 'Purchase Premium!',
  'premium.restore': 'Restore Purchases',
  'premium.back': 'Back',
  'premium.disabled.premium': 'You already have Premium.',
  'premium.disabled.pending': 'Your purchase is waiting for payment or approval.',
  'premium.disabled.unavailable': 'The store isn\'t available right now.',
  'premium.disabled.busy': 'Talking to the store…',
  'premium.outcome.success': 'Welcome to Premium! Ancestry and Character Flaws are now unlocked.',
  'premium.outcome.pending': 'Your purchase is pending. It completes once the payment or approval goes through.',
  'premium.outcome.canceled': 'Purchase canceled.',
  'premium.outcome.declined': 'The payment didn\'t go through. Check your payment method in the store, then try again.',
  'premium.outcome.error': 'The purchase couldn\'t be completed. Please try again.',
  'premium.outcome.alreadyOwned': 'You already own Premium, and it has been restored.',
  'premium.outcome.unverified': 'The purchase couldn\'t be verified. Try Restore Purchases, or contact support through the store.',
  'premium.outcome.unavailable': 'Purchases aren\'t available on this device right now. Please try again later.',
  'premium.restore.found': 'Your Premium purchase has been restored.',
  'premium.restore.none': 'No previous Premium purchase was found for the account signed in to the store.',
  'premium.restore.unreachable': 'The store couldn\'t be reached. Please try again later.',
  'premium.pending.failed': 'Your pending Premium purchase didn\'t go through.',
  'premium.lost': 'Premium is no longer active on this store account.',
  'premium.lost.switched': 'Premium is no longer active on this store account, so FaceBreak switched to {classifier}.',
  'indicator.free': 'Free version. Open Premium',
  'indicator.pending': 'Premium purchase pending. Open Premium',
  'indicator.premium': 'Premium version. Open Premium',
};

// The native classifier_* names (FR-002).
const CLASSIFIER_NAMES: Record<string, string> = {
  'classifier.ancestry': 'Ancestry',
  'classifier.age': 'Age',
  'classifier.character': 'Character',
  'classifier.character-flaws': 'Character Flaws',
  'classifier.emotions': 'Emotions',
  'classifier.eye-color': 'Eye Color',
  'classifier.face-shape': 'Face Shape',
  'classifier.gender': 'Gender',
  'classifier.hair-color': 'Hair Color',
  'classifier.hair-style': 'Hair Style',
  'classifier.physical-features': 'Physical Features',
};

describe('EN_MESSAGES', () => {
  it('has the app keys with the contract English text', () => {
    for (const [key, text] of Object.entries(APP_CONTRACT)) expect(EN_MESSAGES[key as MessageKey]).toBe(text);
  });

  it('has every imported result.* key and the eleven classifier names', () => {
    for (const [key, text] of Object.entries(EN_RESULTS)) expect(EN_MESSAGES[key as MessageKey]).toBe(text);
    for (const [key, text] of Object.entries(CLASSIFIER_NAMES)) expect(EN_MESSAGES[key as MessageKey]).toBe(text);
    expect(Object.keys(EN_MESSAGES).sort()).toEqual([...MESSAGE_KEYS].sort());
  });

  it('moves 002 age.* keys to the imported result.* keys and replaces picker.locked', () => {
    const keys = Object.keys(EN_MESSAGES);
    for (const gone of ['age.apparent', 'age.years', 'age.to', 'picker.locked']) expect(keys).not.toContain(gone);
    expect(EN('result.apparent_age')).toBe('Apparent age:');
    expect(EN('result.years')).toBe('years');
    expect(EN('result.to')).toBe('to');
  });

  it('has no empty value except the trailing-space prefix being non-empty too', () => {
    for (const value of Object.values(EN_MESSAGES)) expect(value.trim()).not.toBe('');
    expect(EN('result.haircolor_touch_of')).toBe('Touch of ');
  });
});

describe('createMessages', () => {
  it('returns the table value when present and the fallback otherwise', () => {
    const messages = createMessages({ 'live.noFace': 'Sin cara' }, EN_MESSAGES);
    expect(messages('live.noFace')).toBe('Sin cara');
    expect(messages('lens.back')).toBe('Back camera');
    expect(createMessages({})('lens.back')).toBe('lens.back');
  });
});

describe('messagesFor', () => {
  // 008 (FR-009): es now has its own value for these keys (native or translated); a key the es
  // table lacks still falls back to English, never the key.
  it('gives the es table value for the 004 still-screen keys, else English', () => {
    const es = messagesFor('es');
    for (const key of ['still.noFace', 'still.openFailed', 'still.loading', 'still.cancel', 'still.permission.close', 'common.ok', 'bar.live', 'bar.gallery', 'bar.takePicture'] as const) {
      expect(es(key)).toBe(MESSAGE_TABLES.es[key] ?? APP_CONTRACT[key]);
      expect(es(key)).not.toBe(key);
    }
    expect(es('common.ok')).toBe('De acuerdo');
  });

  it('gives Spanish result text and English for keys the Spanish table lacks', () => {
    const es = messagesFor('es');
    expect(es('result.apparent_age')).toBe('Edad aparente:');
    expect(es('classifier.age')).toBe('Edad');
    expect(es('result.character_honest_feminine')).toBe('Honesta');
    expect(es('live.noFace')).toBe(MESSAGE_TABLES.es['live.noFace'] ?? 'No face detected');
    expect(messagesFor('en')('result.apparent_age')).toBe('Apparent age:');
  });

  it('gives the es framing lines when es has them, else English (008 FR-009)', () => {
    const es = messagesFor('es');
    expect(es('framing.entertainment')).toBe(MESSAGE_TABLES.es['framing.entertainment'] ?? APP_CONTRACT['framing.entertainment']);
    expect(es('framing.ancestry')).toBe(MESSAGE_TABLES.es['framing.ancestry'] ?? APP_CONTRACT['framing.ancestry']);
    expect(es('picker.premium')).toBe(MESSAGE_TABLES.es['picker.premium'] ?? 'premium');
  });
});

describe('005 share strings (contracts/share-ui.md § Strings; tasks T011)', () => {
  it('has the English share keys exactly, with a single ellipsis character in "Send to…"', () => {
    expect(EN_MESSAGES['bar.share']).toBe('Share');
    expect(EN_MESSAGES['share.header']).toBe('{classifier} prediction brought to you by {logo}');
    expect(EN_MESSAGES['share.chooserTitle']).toBe('Send to…');
    expect(EN_MESSAGES['share.chooserTitle']).not.toContain('...');
    expect(EN_MESSAGES['share.failed']).toBe('Failed to share image');
  });

  it('uses the es table in es (008 translates; native "Enviar a…" and the derived header)', () => {
    const es = messagesFor('es');
    for (const key of ['bar.share', 'share.header', 'share.chooserTitle', 'share.failed'] as const) expect(es(key)).toBe(MESSAGE_TABLES.es[key] ?? EN_MESSAGES[key]);
    expect(es('share.header')).toContain('{classifier}');
    expect(es('share.header')).toContain('{logo}');
  });
});

describe('006 premium strings (contracts/premium-ui.md § Strings; tasks T013)', () => {
  it('has every premium.* and indicator.* key with the exact English text', () => {
    const premiumKeys = APP_MESSAGE_KEYS.filter((k) => k.startsWith('premium.') || k.startsWith('indicator.'));
    expect(premiumKeys).toHaveLength(36);
    for (const key of premiumKeys) expect(EN_MESSAGES[key]).toBe(APP_CONTRACT[key as keyof typeof APP_CONTRACT]);
  });

  it('fills the switched classifier into premium.lost.switched', () => {
    expect(EN_MESSAGES['premium.lost.switched']).toContain('{classifier}');
    expect(EN_MESSAGES['premium.lost.switched'].replace('{classifier}', 'Age')).toBe(
      'Premium is no longer active on this store account, so FaceBreak switched to Age.',
    );
  });

  it('keeps the price placeholders and no outcome message contains a code', () => {
    expect(EN_MESSAGES['premium.price']).toBe('{price} ({currency})');
    for (const key of APP_MESSAGE_KEYS.filter((k) => k.startsWith('premium.outcome.'))) expect(EN_MESSAGES[key]).not.toMatch(/\d/);
  });
});

// --- 007 (contracts/settings-ui.md § Strings, contracts/privacy.md § Notice structure; tasks T013) ---

const SETTINGS_CONTRACT: Record<string, string> = {
  "settings.title": "Settings",
  "settings.open": "Settings",
  "settings.group.display": "Display",
  "settings.group.detection": "Face Detection",
  "settings.group.prediction": "Prediction",
  "settings.group.premium": "Premium Status",
  "settings.group.privacy": "Privacy",
  "settings.group.about": "About",
  "settings.boxLineWidth.title": "Box line width",
  "settings.boxLineWidth.summary": "Line width of the rectangle surrounding the face",
  "settings.boxLineWidth.invalid": "Enter a number from 1 to 20, with at most one decimal place.",
  "settings.boxColor.title": "Box color",
  "settings.boxColor.summary": "Color of the rectangle surrounding the face",
  "settings.fontColor.title": "Font color",
  "settings.fontColor.summary": "Font color used for the artificial intelligence's amazing analysis of the face",
  "settings.fontSize.title": "Font size",
  "settings.fontSize.summary": "Font size used for the artificial intelligence's astonishingly accurate analysis of the face",
  "settings.performanceMode.title": "Performance mode",
  "settings.performanceMode.summary": "Whether to be fast and accurate or slow and unbelievably accurate",
  "settings.performanceMode.fast": "Fast and accurate",
  "settings.performanceMode.accurate": "Slow and even more accurate",
  "settings.analysisTime.title": "Analysis time",
  "settings.analysisTime.summary": "Number of seconds to spend analyzing live video of the face. Large numbers give more stable results, while small numbers give results that update more frequently.",
  "settings.analysisTime.value": "{n, plural, one {# second} other {# seconds}}",
  "settings.analysisTime.invalid": "Enter a whole number of seconds from 1 to 30.",
  "settings.inAppReview.title": "In-App review",
  "settings.inAppReview.summary": "Allow this app to ask you for a review, if you have not done so yet",
  "settings.privacy.title": "Privacy notice",
  "settings.licenses.title": "Open source licenses",
  "settings.licenses.summary": "All of the cool free stuff that made this app possible",
  "settings.about.title": "About FaceBreak",
  "settings.color.red": "Red",
  "settings.color.green": "Green",
  "settings.color.blue": "Blue",
  "settings.color.yellow": "Yellow",
  "settings.color.black": "Black",
  "settings.color.white": "White",
  "settings.color.darkGray": "Dark Gray",
  "settings.color.lightGray": "Light Gray",
  "settings.color.cyan": "Cyan",
  "settings.color.magenta": "Magenta",
  "settings.color.transparent": "Transparent",
  "settings.fontSize.veryLarge": "Very Large",
  "settings.fontSize.large": "Large",
  "settings.fontSize.medium": "Medium",
  "settings.fontSize.small": "Small",
  "settings.fontSize.verySmall": "Very Small",
  "settings.dialog.ok": "OK",
  "settings.dialog.cancel": "Cancel",
  "common.back": "Back",
  "about.version": "Version {version} ({build})",
  "licenses.credits": "Credits",
  "licenses.components": "Open source components",
  "licenses.version": "Version {version}",
  "licenses.viewSource": "View source",
  "privacy.title": "Privacy notice",
  "privacy.onDevice.heading": "Your photos stay on your device",
  "privacy.onDevice.body": "FaceBreak analyses faces on your device. Photos, camera frames and results never leave your device, unless you choose to share a result. When you share, you pick the app that receives the image.",
  "privacy.noTracking.heading": "No ads or tracking",
  "privacy.noTracking.body": "FaceBreak contains no advertising and no tracking, and it does not sell any data about you. The only information that leaves your device is described under Network use.",
  "privacy.network.heading": "Network use",
  "privacy.network.mlkit": "FaceBreak finds faces with Google's ML Kit, which runs on your device. ML Kit sends Google technical information about how it runs: device and app details, performance measurements, events and error codes, and an identifier for this installation that does not identify you. Your photos, camera frames and results are never sent. Google uses this information to maintain and improve ML Kit, as described in Google's privacy policy.",
  "privacy.network.body": "The only other network use is your app store's purchase and restore service (Google Play or the App Store), handled by the store under its own privacy policy. Review requests are shown by the store or the system.",
  "privacy.stored.heading": "What is stored on your device",
  "privacy.stored.body": "Your settings, the last classifier you chose, when the app last asked for a review, your Premium status, and temporary images that are deleted automatically. Uninstalling FaceBreak removes all of it.",
  "privacy.permissions.heading": "Permissions",
  "privacy.permissions.body": "The camera is used only to classify faces on your device. Photos are chosen with the system photo picker, which gives FaceBreak only the photo you choose; FaceBreak does not ask for access to your photo library.",
  "privacy.contact.heading": "Contact",
  "privacy.contact.body": "Questions about privacy: {email}",
  "privacy.viewOnline": "View online",
  "privacy.updated": "Last updated {date}",
};

// A-23: Spanish from the native values-es/strings.xml.
const SETTINGS_ES: Record<string, string> = {
  "settings.group.display": "Pantalla",
  "settings.group.detection": "Detección de Rostros",
  "settings.group.prediction": "Predicción",
  "settings.group.premium": "Estado Premium",
  "settings.group.privacy": "Privacidad",
  "settings.boxLineWidth.title": "Ancho de Línea del Rectángulo",
  "settings.boxLineWidth.summary": "Ancho de la línea que rodea la cara",
  "settings.boxColor.title": "Color del Rectángulo",
  "settings.boxColor.summary": "Color del rectángulo que rodea la cara",
  "settings.fontColor.title": "Color de la Fuente",
  "settings.fontColor.summary": "Color de la fuente utilizado para el análisis de inteligencia artificial",
  "settings.fontSize.title": "Tamaño de la Fuente",
  "settings.fontSize.summary": "Tamaño de la fuente utilizada para el análisis de inteligencia artificial",
  "settings.performanceMode.title": "Modo de Rendimiento",
  "settings.performanceMode.summary": "Ya sea rápido y preciso o lento y extremadamente preciso",
  "settings.performanceMode.fast": "Rápido y Preciso",
  "settings.performanceMode.accurate": "Lento y Muy Preciso",
  "settings.analysisTime.title": "Tiempo de Análisis",
  "settings.analysisTime.summary": "Número de segundos dedicados a analizar el video en vivo. Números más grandes proporcionan resultados más estables, mientras que números más pequeños ofrecen resultados con actualizaciones más frecuentes.",
  "settings.inAppReview.title": "Revisión en la Aplicación",
  "settings.inAppReview.summary": "Permitir que esta aplicación solicite una revisión si aún no lo has hecho",
  "settings.licenses.title": "Licencias de Código Abierto",
  "settings.licenses.summary": "Todos los elementos gratuitos que hicieron posible esta aplicación.",
  "settings.color.red": "Rojo",
  "settings.color.green": "Verde",
  "settings.color.blue": "Azul",
  "settings.color.yellow": "Amarillo",
  "settings.color.black": "Negro",
  "settings.color.white": "Blanco",
  "settings.color.darkGray": "Gris Oscuro",
  "settings.color.lightGray": "Gris Claro",
  "settings.color.cyan": "Cian",
  "settings.color.magenta": "Magenta",
  "settings.color.transparent": "Transparente",
  "settings.fontSize.veryLarge": "Muy Grande",
  "settings.fontSize.large": "Grande",
  "settings.fontSize.medium": "Medio",
  "settings.fontSize.small": "Pequeño",
  "settings.fontSize.verySmall": "Muy Pequeño",
};

describe('007 settings, about, licences and privacy strings', () => {
  it('every key exists in APP_MESSAGE_KEYS with the contract English', () => {
    for (const [key, text] of Object.entries(SETTINGS_CONTRACT)) {
      expect(APP_MESSAGE_KEYS).toContain(key);
      expect(EN_MESSAGES[key as MessageKey]).toBe(text);
    }
  });

  it('has a label for every colour and font size key and both performance modes', () => {
    for (const key of ['red', 'green', 'blue', 'yellow', 'black', 'white', 'darkGray', 'lightGray', 'cyan', 'magenta', 'transparent']) expect(EN_MESSAGES[`settings.color.${key}` as MessageKey]).toBeTruthy();
    for (const key of ['veryLarge', 'large', 'medium', 'small', 'verySmall']) expect(EN_MESSAGES[`settings.fontSize.${key}` as MessageKey]).toBeTruthy();
    expect(EN('settings.performanceMode.fast')).toBe('Fast and accurate');
    expect(EN('settings.performanceMode.accurate')).toBe('Slow and even more accurate');
  });

  it('es has the native Spanish labels (A-23) and its own or English text for the rest (008)', () => {
    const es = messagesFor('es');
    for (const [key, text] of Object.entries(SETTINGS_ES)) expect(es(key as MessageKey)).toBe(text);
    expect(es('settings.color.red')).toBe('Rojo');
    expect(es('settings.boxLineWidth.invalid')).toBe(MESSAGE_TABLES.es['settings.boxLineWidth.invalid'] ?? SETTINGS_CONTRACT['settings.boxLineWidth.invalid']);
    expect(es('privacy.onDevice.heading')).toBe(MESSAGE_TABLES.es['privacy.onDevice.heading'] ?? SETTINGS_CONTRACT['privacy.onDevice.heading']);
  });

  it('no string mentions GDPR, consent, usage data or personalized ads (FR-003, SC-007)', () => {
    for (const table of [EN_MESSAGES, SETTINGS_ES]) {
      for (const [key, value] of Object.entries(table)) {
        if (!key.startsWith('settings.') && !key.startsWith('about.') && !key.startsWith('privacy.')) continue;
        expect(value).not.toMatch(/GDPR|consent|usage data|personali[sz]ed ads|Datos de Uso|consentimiento/i);
      }
    }
  });

  it('the privacy text substitutes {email} and the range messages state the range', () => {
    expect(EN('privacy.contact.body')).toContain('{email}');
    expect(EN('settings.boxLineWidth.invalid')).toMatch(/1 to 20/);
    expect(EN('settings.analysisTime.invalid')).toMatch(/1 to 30/);
  });
});

// --- 008 (contracts/strings.md § New keys, § Changed keys; tasks T011, T042, T074) ---

const CONTRACT_008: Record<Keys008 | 'privacy.translationNote', string> = {
  'result.age.single': 'Apparent age: {age}',
  'result.age.range': 'Apparent age: {age} years ({min} to {max})',
  'picker.premiumLabel': '{name}, premium',
  'a11y.result': '{classifier}. {lines}',
  'a11y.lineSeparator': '. ',
  'permission.denied.bodyWithGallery': "Camera access is off, so live analysis can't run. You can still analyse photos from your gallery.",
  'permission.blocked.bodyWithGallery':
    "Camera access is off, so live analysis can't run. To turn it on, allow camera access for FaceBreak in Settings. You can still analyse photos from your gallery.",
  'permission.ios.cameraUsage': 'FaceBreak uses the camera to analyse faces live on this device. Images never leave your phone.',
  'privacy.translationNote': 'This translation is provided for convenience. If it differs from the English notice, the English notice applies.',
  'error.startup': "FaceBreak couldn't start. Close the app and open it again.",
};

describe('008 strings', () => {
  it('has every new key with the contract English', () => {
    for (const [key, text] of Object.entries(CONTRACT_008)) {
      expect(APP_MESSAGE_KEYS).toContain(key);
      expect(EN_MESSAGES[key as MessageKey]).toBe(text);
    }
  });

  it('the age messages equal native\'s concatenation of the English fragments (FR-005)', () => {
    expect(EN_MESSAGES['result.age.single']).toBe(`${EN_MESSAGES['result.apparent_age']} {age}`);
    expect(EN_MESSAGES['result.age.range']).toBe(`${EN_MESSAGES['result.apparent_age']} {age} ${EN_MESSAGES['result.years']} ({min} ${EN_MESSAGES['result.to']} {max})`);
  });

  it('settings.analysisTime.value is a plural: 1 second, 2 seconds', () => {
    expect(EN('settings.analysisTime.value', { n: 1 })).toBe('1 second');
    expect(EN('settings.analysisTime.value', { n: 2 })).toBe('2 seconds');
  });
});

describe('Messages with params (008 FR-009, data-model.md Localization.messages)', () => {
  it('returns the stored text without params, so 003-007 callers are unchanged', () => {
    expect(EN('premium.lost.switched')).toContain('{classifier}');
    expect(EN('share.header')).toBe('{classifier} prediction brought to you by {logo}');
  });

  it('formats params in the format locale', () => {
    expect(EN('result.age.range', { age: 31, min: 25, max: 38 })).toBe('Apparent age: 31 years (25 to 38)');
    const arEg = createMessages([{ 'result.age.single': 'العمر {age}' }, EN_MESSAGES], { formatLocale: 'ar-EG', direction: 'rtl' });
    expect(arEg('result.age.single', { age: 31 })).toBe('العمر ٣١');
  });

  it('looks up table → parent → English and never returns a key or an empty string for a typed key', () => {
    const messages = createMessages([{ 'live.noFace': 'child' }, { 'live.noFace': 'parent', 'lens.back': 'parent back' }, EN_MESSAGES]);
    expect(messages('live.noFace')).toBe('child');
    expect(messages('lens.back')).toBe('parent back');
    expect(messages('lens.front')).toBe('Front camera');
    for (const key of MESSAGE_KEYS) expect(messages(key)).not.toBe('');
  });

  it('falls back to the next table when a message does not parse', () => {
    const messages = createMessages([{ 'premium.lost.switched': 'broken {classifier' }, EN_MESSAGES]);
    expect(messages('premium.lost.switched', { classifier: 'Age' })).toBe('Premium is no longer active on this store account, so FaceBreak switched to Age.');
  });

  it('throws on a missing param when strict, keeps the text otherwise', () => {
    expect(() => EN('result.age.single', {})).toThrow(/missing parameter \{age\}/);
    const lenient = createMessages([EN_MESSAGES], { strict: false });
    expect(lenient('result.age.single', {})).toBe('Apparent age: {age}');
  });
});
