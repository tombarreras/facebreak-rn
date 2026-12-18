import { describe, expect, it } from '@jest/globals';

import type { PermissionAnswer, PermissionStatus, PlatformPermission } from './permission.ts';
import { mapPermission } from './permission.ts';

describe('mapPermission (data-model.md PermissionStatus, A-6)', () => {
  const rows: [PlatformPermission, boolean, PermissionAnswer, PermissionStatus][] = [
    ['authorized', false, null, 'granted'],
    ['authorized', true, 'refused', 'granted'],
    ['authorized', true, 'granted', 'granted'],
    ['denied', false, null, 'permanently-denied'],
    ['denied', true, 'refused', 'permanently-denied'],
    ['restricted', false, null, 'permanently-denied'],
    ['restricted', true, 'refused', 'permanently-denied'],
    ['not-determined', false, null, 'not-asked'],
    ['not-determined', true, 'granted', 'not-asked'],
    ['not-determined', true, 'refused', 'denied'],
  ];
  it.each(rows)('%s, asked %s, last answer %s → %s', (platform, asked, answer, expected) => {
    expect(mapPermission(platform, asked, answer)).toBe(expected);
  });
});
