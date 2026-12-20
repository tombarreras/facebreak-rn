import { FilePreferenceStore, PREFERENCES_FILE_NAME } from './file-preferences';

// An in-memory expo-file-system: files by name under the document directory.
const mockFiles = new Map<string, string>();
const mockCreated: string[] = [];
jest.mock('expo-file-system', () => {
  class MockFile {
    readonly name: string;
    constructor(_dir: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    create() {
      mockCreated.push(this.name);
      mockFiles.set(this.name, '');
    }
    text() {
      const text = mockFiles.get(this.name);
      return text === undefined ? Promise.reject(new Error('missing')) : Promise.resolve(text);
    }
    textSync() {
      const text = mockFiles.get(this.name);
      if (text === undefined) throw new Error('missing');
      if (text === 'THROW') throw new Error('unreadable');
      return text;
    }
    async write(content: string) {
      // Yield, so interleaved writes would lose data.
      await new Promise((resolve) => setTimeout(resolve, 1));
      mockFiles.set(this.name, content);
    }
  }
  return { File: MockFile, Paths: { document: 'document' } };
});

beforeEach(() => {
  mockFiles.clear();
  mockCreated.length = 0;
});

describe('FilePreferenceStore (contracts/selection-persistence.md § Adapter)', () => {
  it('returns null when the file is missing', async () => {
    await expect(new FilePreferenceStore().read('selectedClassifier')).resolves.toBeNull();
  });

  it.each([['not json'], ['{"version":2,"values":{"selectedClassifier":"age"}}'], ['{"version":1}'], ['[]'], ['null']])('returns null for a bad file %s (FR-034)', async (text) => {
    mockFiles.set(PREFERENCES_FILE_NAME, text);
    await expect(new FilePreferenceStore().read('selectedClassifier')).resolves.toBeNull();
  });

  it('writes the versioned object and keeps other keys', async () => {
    mockFiles.set(PREFERENCES_FILE_NAME, '{"version":1,"values":{"other":"x"}}');
    const store = new FilePreferenceStore();
    await store.write('selectedClassifier', 'hair-color');
    expect(JSON.parse(mockFiles.get(PREFERENCES_FILE_NAME) ?? '')).toEqual({ version: 1, values: { other: 'x', selectedClassifier: 'hair-color' } });
    await expect(store.read('selectedClassifier')).resolves.toBe('hair-color');
  });

  it('writes exactly the contract content to preferences.json and creates no other file', async () => {
    await new FilePreferenceStore().write('selectedClassifier', 'hair-color');
    expect(mockFiles.get(PREFERENCES_FILE_NAME)).toBe('{"version":1,"values":{"selectedClassifier":"hair-color"}}');
    expect([...mockFiles.keys()]).toEqual([PREFERENCES_FILE_NAME]);
    expect(mockCreated).toEqual([PREFERENCES_FILE_NAME]);
  });

  it('serializes concurrent writes so both land', async () => {
    const store = new FilePreferenceStore();
    await Promise.all([store.write('a', '1'), store.write('b', '2')]);
    expect(JSON.parse(mockFiles.get(PREFERENCES_FILE_NAME) ?? '')).toEqual({ version: 1, values: { a: '1', b: '2' } });
  });

  it('a failed write rejects but does not block later writes', async () => {
    const store = new FilePreferenceStore(() => {
      throw new Error('no disk');
    });
    await expect(store.write('a', '1')).rejects.toThrow('no disk');
    await expect(store.read('a')).resolves.toBeNull();
  });
});

describe('FilePreferenceStore.readAllSync (007 contracts/settings-core.md § Adapter, A-8)', () => {
  it('gives {} when the file is missing', () => {
    expect(new FilePreferenceStore().readAllSync()).toEqual({});
  });

  it.each([['not json'], ['{"version":2,"values":{"settings.boxColor":"red"}}'], ['{"version":1}'], ['[]'], ['null'], ['THROW']])('gives {} for a bad file %s', (text) => {
    mockFiles.set(PREFERENCES_FILE_NAME, text);
    expect(new FilePreferenceStore().readAllSync()).toEqual({});
  });

  it('gives the string values of a valid file', () => {
    mockFiles.set(PREFERENCES_FILE_NAME, '{"version":1,"values":{"settings.boxColor":"red","selectedClassifier":"age","bad":3}}');
    expect(new FilePreferenceStore().readAllSync()).toEqual({ 'settings.boxColor': 'red', selectedClassifier: 'age' });
  });

  it('never throws, even when the file cannot be opened', () => {
    const store = new FilePreferenceStore(() => {
      throw new Error('no disk');
    });
    expect(store.readAllSync()).toEqual({});
  });
});
