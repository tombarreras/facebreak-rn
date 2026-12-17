import { describe, expect, it } from '@jest/globals';

import { EN, EN_MESSAGES } from './en.ts';
import type { MessageKey } from './messages.ts';
import { createMessages, MESSAGE_KEYS } from './messages.ts';

// contracts/live-screen.md § Strings.
const CONTRACT: Record<MessageKey, string> = {
  'classifier.age': 'Age',
  'age.apparent': 'Apparent age:',
  'age.years': 'years',
  'age.to': 'to',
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
  'picker.locked': 'locked, premium',
  'picker.hint': 'Opens the list of classifiers',
  'lens.switch': 'Switch camera',
  'lens.front': 'Front camera',
  'lens.back': 'Back camera',
};

describe('EN_MESSAGES', () => {
  it('has exactly the contract keys with the contract English text', () => {
    expect(EN_MESSAGES).toEqual(CONTRACT);
    expect(Object.keys(EN_MESSAGES).sort()).toEqual([...MESSAGE_KEYS].sort());
  });

  it('has no empty value', () => {
    for (const value of Object.values(EN_MESSAGES)) expect(value.trim()).not.toBe('');
  });
});

describe('createMessages', () => {
  it('returns a function that gives the text of each key', () => {
    const messages = createMessages(EN_MESSAGES);
    for (const key of MESSAGE_KEYS) expect(messages(key)).toBe(CONTRACT[key]);
    expect(EN('age.apparent')).toBe('Apparent age:');
  });
});
