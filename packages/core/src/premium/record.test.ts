import { describe, expect, it } from '@jest/globals';

import type { EntitlementRecord } from './record.ts';
import { parseEntitlementRecord, serializeEntitlementRecord } from './record.ts';

const BASE: EntitlementRecord = {
  version: 1,
  status: 'premium',
  source: 'purchase',
  lastConfirmedAt: '2026-12-19T10:00:00.000Z',
  pendingSince: null,
  notOwnedSessions: 0,
  lastNotOwnedSession: null,
  ackDue: false,
};

const withFields = (fields: Record<string, unknown>) => JSON.stringify({ ...BASE, ...fields });

describe('EntitlementRecord (data-model.md § EntitlementRecord, research §6)', () => {
  it.each<EntitlementRecord>([
    BASE,
    { ...BASE, source: 'family' },
    { ...BASE, source: 'restore', notOwnedSessions: 1, lastNotOwnedSession: 'session-a', ackDue: true },
    { ...BASE, status: 'pending', source: null, pendingSince: '2026-12-19T09:00:00.000Z' },
    { ...BASE, status: 'free', source: null, lastConfirmedAt: null },
  ])('round-trips status $status source $source', (record) => {
    expect(parseEntitlementRecord(serializeEntitlementRecord(record))).toEqual(record);
  });

  it.each([
    ['a wrong version', withFields({ version: 2 })],
    ['a missing version', withFields({ version: undefined })],
    ['an unknown status', withFields({ status: 'gold' })],
    ['a non-string date', withFields({ lastConfirmedAt: 12 })],
    ['a non-string pendingSince', withFields({ pendingSince: {} })],
    ['notOwnedSessions 2', withFields({ notOwnedSessions: 2 })],
    ['notOwnedSessions -1', withFields({ notOwnedSessions: -1 })],
    ['a source outside the enum', withFields({ source: 'gift' })],
    ['a non-boolean ackDue', withFields({ ackDue: 'yes' })],
    ['a non-string session', withFields({ lastNotOwnedSession: 3 })],
    ['malformed JSON', '{"version":1,'],
    ['empty text', ''],
    ['an array', '[]'],
    ['null', 'null'],
  ])('reads %s as missing', (_name, text) => {
    expect(parseEntitlementRecord(text)).toBeNull();
  });

  it('keeps source null unless the status is premium', () => {
    expect(parseEntitlementRecord(withFields({ status: 'free', source: 'purchase' }))?.source).toBeNull();
    expect((JSON.parse(serializeEntitlementRecord({ ...BASE, status: 'pending', source: 'purchase' })) as { source: unknown }).source).toBeNull();
  });
});
