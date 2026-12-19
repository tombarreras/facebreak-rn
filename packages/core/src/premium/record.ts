// The persisted entitlement record, entitlement.json (006 data-model.md § EntitlementRecord;
// research §6; FR-006). Anything invalid reads as no record (first-launch behaviour).
import type { EntitlementStatus } from '../classifiers/entitlements.ts';
import { ENTITLEMENT_RECORD_VERSION } from './constants.ts';

export type EntitlementSource = 'purchase' | 'family' | 'restore';

export interface EntitlementRecord {
  readonly version: typeof ENTITLEMENT_RECORD_VERSION;
  readonly status: EntitlementStatus;
  /** How premium was last confirmed; null unless premium. */
  readonly source: EntitlementSource | null;
  /** ISO-8601; diagnostics and tests only, never expiry (A4). */
  readonly lastConfirmedAt: string | null;
  /** ISO-8601; set when the status became pending (A-9). */
  readonly pendingSince: string | null;
  /** FR-008: launches in a row with a not-owned answer while premium; 2 downgrades, so never stored. */
  readonly notOwnedSessions: 0 | 1;
  /** A1: the session that last counted. */
  readonly lastNotOwnedSession: string | null;
  /** FR-017: a verified purchase is still unacknowledged / unfinished. */
  readonly ackDue: boolean;
}

/** The on-device cache: a synchronous read before the first frame (A-10), serialized writes. */
export interface EntitlementCachePort {
  read(): EntitlementRecord | null;
  /** `null` deletes the record. */
  write(record: EntitlementRecord | null): Promise<void>;
}

const STATUSES: readonly string[] = ['free', 'pending', 'premium'];
const SOURCES: readonly string[] = ['purchase', 'family', 'restore'];

const nullableString = (value: unknown): value is string | null => value === null || typeof value === 'string';

/** Parses entitlement.json; any invalid field makes the whole record missing (`null`). */
export function parseEntitlementRecord(text: string): EntitlementRecord | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const data = parsed as Record<string, unknown>;
  if (data.version !== ENTITLEMENT_RECORD_VERSION) return null;
  if (typeof data.status !== 'string' || !STATUSES.includes(data.status)) return null;
  if (data.source !== null && data.source !== undefined && (typeof data.source !== 'string' || !SOURCES.includes(data.source))) return null;
  if (!nullableString(data.lastConfirmedAt) || !nullableString(data.pendingSince) || !nullableString(data.lastNotOwnedSession)) return null;
  if (data.notOwnedSessions !== 0 && data.notOwnedSessions !== 1) return null;
  if (typeof data.ackDue !== 'boolean') return null;
  const status = data.status as EntitlementStatus;
  return {
    version: ENTITLEMENT_RECORD_VERSION,
    status,
    source: status === 'premium' ? ((data.source ?? null) as EntitlementSource | null) : null,
    lastConfirmedAt: data.lastConfirmedAt,
    pendingSince: data.pendingSince,
    notOwnedSessions: data.notOwnedSessions,
    lastNotOwnedSession: data.lastNotOwnedSession,
    ackDue: data.ackDue,
  };
}

export function serializeEntitlementRecord(record: EntitlementRecord): string {
  const { version, status, source, lastConfirmedAt, pendingSince, notOwnedSessions, lastNotOwnedSession, ackDue } = record;
  return JSON.stringify({ version, status, source: status === 'premium' ? source : null, lastConfirmedAt, pendingSince, notOwnedSessions, lastNotOwnedSession, ackDue });
}
