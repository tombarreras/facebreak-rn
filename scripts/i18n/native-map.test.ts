// 008 FR-004, FR-006, A-29: the native map covers every native translatable name (tasks T015). The
// names come from the committed evidence list i18n/native-names.json (written by i18n:import), never
// from the native checkout, which CI does not have.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MESSAGE_KEYS } from '@facebreak/core';

import { COMBINED, FOLDER_TAGS, NATIVE_MAP, parentOf, shippedLocaleTags, tagOfFolder } from './native-map.ts';

const REPO = join(__dirname, '..', '..');
const evidence = JSON.parse(readFileSync(join(REPO, 'i18n', 'native-names.json'), 'utf8')) as { repo: string; commit: string; names: string[] };

describe('native-names.json (A-29)', () => {
  it('lists the 459 translatable native names, sorted, with the native commit', () => {
    expect(evidence.repo).toBe('tombarreras/facebreak');
    expect(evidence.commit).toBe('21efe0f45afa878795f22548e16281d52fdecea7');
    expect(evidence.names).toHaveLength(459);
    expect(evidence.names).toEqual([...evidence.names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });
});

describe('NATIVE_MAP', () => {
  it('maps every translatable native name and nothing else', () => {
    const unmapped = evidence.names.filter((name) => NATIVE_MAP[name] === undefined);
    expect(unmapped).toEqual([]);
    const extra = Object.keys(NATIVE_MAP).filter((name) => !evidence.names.includes(name));
    expect(extra).toEqual([]);
  });

  it('targets only real keys, each from one name', () => {
    const keys = new Set<string>(MESSAGE_KEYS);
    const seen = new Map<string, string>();
    for (const [name, mapping] of Object.entries(NATIVE_MAP)) {
      const target = mapping.kind === 'key' ? mapping.key : mapping.kind === 'fragment' ? mapping.key : undefined;
      if (target === undefined) continue;
      expect([name, keys.has(target)]).toEqual([name, true]);
      expect([target, seen.get(target)]).toEqual([target, undefined]);
      seen.set(target, name);
    }
  });

  it('gives every exclusion a reason and a note', () => {
    for (const [name, mapping] of Object.entries(NATIVE_MAP)) {
      if (mapping.kind !== 'exclude') continue;
      expect([name, ['retired', 'superseded'].includes(mapping.reason)]).toEqual([name, true]);
      expect(mapping.note.trim()).not.toBe('');
    }
  });

  it('every COMBINED fragment is a fragment mapping used by that key', () => {
    for (const [key, template] of Object.entries(COMBINED)) {
      const keys = new Set<string>(MESSAGE_KEYS);
      expect(keys.has(key)).toBe(true);
      for (const [, name = ''] of template.matchAll(/\{(\w+)\}/g)) {
        const mapping = NATIVE_MAP[name];
        if (mapping === undefined) continue; // a runtime placeholder ({age}, {classifier}, …)
        expect(mapping.kind).toBe('fragment');
        if (mapping.kind === 'fragment') expect(mapping.usedBy).toContain(key);
      }
    }
  });

  it('retires the ads, consent and analytics strings (A-20)', () => {
    for (const name of ['failed_to_obtain_consent', 'pref_gdpr_title', 'pref_privacy_analytics_title', 'pref_privacy_personalized_ads_title', 'message_current_settings']) {
      expect(NATIVE_MAP[name]).toMatchObject({ kind: 'exclude', reason: 'retired' });
    }
    expect(NATIVE_MAP.pref_category_privacy).toMatchObject({ kind: 'key', key: 'settings.group.privacy' });
    expect(NATIVE_MAP.pref_privacy_in_app_reviews_title).toMatchObject({ kind: 'key', key: 'settings.inAppReview.title' });
  });
});

describe('FOLDER_TAGS', () => {
  it('covers the 50 native locale folders by the general rule', () => {
    expect(Object.keys(FOLDER_TAGS)).toHaveLength(50);
    for (const [folder, tag] of Object.entries(FOLDER_TAGS)) expect([folder, tagOfFolder(folder)]).toEqual([folder, tag]);
    expect(tagOfFolder('values-b+fil')).toBe('fil');
    expect(tagOfFolder('values-in')).toBe('id');
    expect(tagOfFolder('values-iw')).toBe('he');
    expect(tagOfFolder('values-no')).toBe('nb');
    expect(tagOfFolder('values-ar-rEG')).toBe('ar-EG');
    expect(tagOfFolder('values-zh')).toBe('zh-Hant');
    expect(tagOfFolder('values-night')).toBeNull();
    expect(tagOfFolder('values')).toBeNull();
  });

  it('ships English, every folder and zh-Hans (FR-002, A-8, A-31)', () => {
    const tags = shippedLocaleTags();
    expect(tags).toHaveLength(52);
    expect(tags).toContain('en');
    expect(tags).toContain('zh-Hans');
    expect(new Set(tags).size).toBe(tags.length);
    expect(parentOf('ar-EG')).toBe('ar');
    expect(parentOf('en-GB')).toBe('en');
    expect(parentOf('de')).toBeNull();
  });
});
