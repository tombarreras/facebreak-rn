import { describe, expect, it } from '@jest/globals';

import { EN, EN_MESSAGES } from './en.ts';
import { EN_RESULTS } from './en-results.ts';
import { ES_RESULTS } from './es-results.ts';
import { messagesFor } from './locales.ts';
import type { MessageKey } from './messages.ts';
import { APP_MESSAGE_KEYS, createMessages, MESSAGE_KEYS } from './messages.ts';

// 002 contracts/live-screen.md § Strings, as changed by 003 (picker.premium, framing.*).
const APP_CONTRACT: Record<(typeof APP_MESSAGE_KEYS)[number], string> = {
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
  it('falls back to English for the 004 still-screen keys in es (008 translates)', () => {
    const es = messagesFor('es');
    for (const key of ['still.noFace', 'still.openFailed', 'still.loading', 'still.cancel', 'still.permission.close', 'common.ok', 'bar.live', 'bar.gallery', 'bar.takePicture'] as const) {
      expect(es(key)).toBe(APP_CONTRACT[key]);
    }
  });

  it('gives Spanish result text and English for keys the Spanish table lacks', () => {
    const es = messagesFor('es');
    expect(es('result.apparent_age')).toBe('Edad aparente:');
    expect(es('classifier.age')).toBe('Edad');
    expect(es('result.character_honest_feminine')).toBe('Honesta');
    expect(ES_RESULTS['live.noFace' as never]).toBeUndefined();
    expect(es('live.noFace')).toBe('No face detected');
    expect(messagesFor('en')('result.apparent_age')).toBe('Apparent age:');
  });

  it('falls back to the English framing lines in es (research §7)', () => {
    const es = messagesFor('es');
    expect(es('framing.entertainment')).toBe(APP_CONTRACT['framing.entertainment']);
    expect(es('framing.ancestry')).toBe(APP_CONTRACT['framing.ancestry']);
    expect(es('picker.premium')).toBe('premium');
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

  it('falls back to English in es (A-15; 008 translates)', () => {
    const es = messagesFor('es');
    for (const key of ['bar.share', 'share.header', 'share.chooserTitle', 'share.failed'] as const) expect(es(key)).toBe(EN_MESSAGES[key]);
  });
});
