import type { EntitlementRecord } from '@facebreak/core';

import { ENTITLEMENT_FILE_NAME, ENTITLEMENT_PART_NAME, FileEntitlementCache } from './entitlement-file';

// An in-memory expo-file-system: files by name under the document directory.
const mockFiles = new Map<string, string>();
const mockOps: string[] = [];
let mockFailWrite = false;
let mockFailRead = false;
jest.mock('expo-file-system', () => {
  class MockFile {
    name: string;
    constructor(_dir: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    create() {
      if (mockFiles.has(this.name)) throw new Error('exists');
      mockFiles.set(this.name, '');
    }
    delete() {
      mockOps.push(`delete ${this.name}`);
      mockFiles.delete(this.name);
    }
    textSync() {
      if (mockFailRead) throw new Error('unreadable');
      const text = mockFiles.get(this.name);
      if (text === undefined) throw new Error('missing');
      return text;
    }
    text() {
      return Promise.reject(new Error('the cache must be read synchronously'));
    }
    async write(content: string) {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (mockFailWrite) throw new Error('disk full');
      mockOps.push(`write ${this.name} ${content}`);
      mockFiles.set(this.name, content);
    }
    async move(target: MockFile, options?: { overwrite?: boolean }) {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (mockFiles.has(target.name) && !options?.overwrite) throw new Error('exists');
      mockOps.push(`move ${this.name} ${target.name}`);
      mockFiles.set(target.name, mockFiles.get(this.name) ?? '');
      mockFiles.delete(this.name);
      this.name = target.name;
    }
  }
  return { File: MockFile, Paths: { document: 'document' } };
});

const record = (status: EntitlementRecord['status']): EntitlementRecord => ({
  version: 1,
  status,
  source: status === 'premium' ? 'purchase' : null,
  lastConfirmedAt: null,
  pendingSince: null,
  notOwnedSessions: 0,
  lastNotOwnedSession: null,
  ackDue: false,
});

beforeEach(() => {
  mockFiles.clear();
  mockOps.length = 0;
  mockFailWrite = false;
  mockFailRead = false;
});

describe('FileEntitlementCache (research §6, FR-006)', () => {
  it('read() returns null for a missing, unreadable or malformed file', () => {
    const cache = new FileEntitlementCache();
    expect(cache.read()).toBeNull();
    mockFiles.set(ENTITLEMENT_FILE_NAME, '{"version":1');
    expect(cache.read()).toBeNull();
    mockFiles.set(ENTITLEMENT_FILE_NAME, JSON.stringify(record('premium')));
    mockFailRead = true;
    expect(cache.read()).toBeNull();
  });

  it('read() is synchronous and parses the record', () => {
    mockFiles.set(ENTITLEMENT_FILE_NAME, JSON.stringify(record('premium')));
    expect(new FileEntitlementCache().read()).toEqual(record('premium'));
  });

  it('write() writes the .part file, then moves it over entitlement.json', async () => {
    mockFiles.set(ENTITLEMENT_FILE_NAME, JSON.stringify(record('free')));
    const cache = new FileEntitlementCache();
    await cache.write(record('premium'));
    expect(mockOps).toEqual([`write ${ENTITLEMENT_PART_NAME} ${JSON.stringify(record('premium'))}`, `move ${ENTITLEMENT_PART_NAME} ${ENTITLEMENT_FILE_NAME}`]);
    expect([...mockFiles.keys()]).toEqual([ENTITLEMENT_FILE_NAME]);
    expect(cache.read()).toEqual(record('premium'));
  });

  it('serializes concurrent writes in call order', async () => {
    const cache = new FileEntitlementCache();
    await Promise.all([cache.write(record('pending')), cache.write(record('premium')), cache.write(record('free'))]);
    expect(cache.read()?.status).toBe('free');
    const writes = mockOps.filter((op) => op.startsWith('write')).map((op) => (JSON.parse(op.slice(op.indexOf('{'))) as { status: string }).status);
    expect(writes).toEqual(['pending', 'premium', 'free']);
  });

  it('write(null) deletes the file', async () => {
    mockFiles.set(ENTITLEMENT_FILE_NAME, JSON.stringify(record('premium')));
    const cache = new FileEntitlementCache();
    await cache.write(null);
    expect(mockFiles.has(ENTITLEMENT_FILE_NAME)).toBe(false);
    expect(cache.read()).toBeNull();
  });

  it('a write error rejects, keeps the old record and leaves no .part file', async () => {
    mockFiles.set(ENTITLEMENT_FILE_NAME, JSON.stringify(record('free')));
    const cache = new FileEntitlementCache();
    mockFailWrite = true;
    await expect(cache.write(record('premium'))).rejects.toThrow('disk full');
    expect(mockFiles.has(ENTITLEMENT_PART_NAME)).toBe(false);
    expect(cache.read()).toEqual(record('free'));
    mockFailWrite = false;
    await cache.write(record('premium'));
    expect(cache.read()?.status).toBe('premium');
  });
});
