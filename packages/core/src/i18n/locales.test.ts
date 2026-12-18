import { describe, expect, it } from '@jest/globals';

import { EN_MESSAGES } from './en.ts';
import { isGenderedLocale, isGenderedTable, MESSAGE_TABLES } from './locales.ts';
import type { MessageKey, MessageTable } from './messages.ts';

describe('isGenderedLocale (FR-037)', () => {
  it('is true for es and false for en with the imported tables', () => {
    expect(isGenderedLocale('es')).toBe(true);
    expect(isGenderedLocale('en')).toBe(false);
    expect(Object.keys(MESSAGE_TABLES)).toEqual(['en', 'es']);
  });

  it('is computed from the tables: equal pairs are not gendered, one differing pair is', () => {
    const same: Record<string, string> = {};
    for (const key of Object.keys(EN_MESSAGES) as MessageKey[]) if (key.endsWith('_feminine') || key.endsWith('_masculine')) same[key] = 'same';
    expect(isGenderedTable(same as Partial<MessageTable>)).toBe(false);
    expect(isGenderedTable({ ...(same as Partial<MessageTable>), 'result.character_kind_feminine': 'Amable-a' })).toBe(true);
  });
});
