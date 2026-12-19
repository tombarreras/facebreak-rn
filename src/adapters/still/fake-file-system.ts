// An in-memory expo-file-system for app tests of the still screen (File, Directory, Paths.cache).
// Test support only: imported by *.test.ts(x) through jest.mock('expo-file-system', ...).
export const FAKE_CACHE_ROOT = 'file:///data/app/cache/';

export class FakeFileSystem {
  readonly files = new Map<string, Uint8Array>();
  readonly deleted: string[] = [];
  failDeletes = false;

  reset(): void {
    this.files.clear();
    this.deleted.length = 0;
    this.failDeletes = false;
  }
}

export const fakeFs = new FakeFileSystem();

type Part = string | { readonly uri: string };

function join(parts: readonly Part[], dir: boolean): string {
  let uri = '';
  for (const part of parts) {
    const text = typeof part === 'string' ? part : part.uri;
    if (uri === '') uri = text;
    else uri = `${uri.replace(/\/+$/, '')}/${text.replace(/^\/+/, '')}`;
  }
  return dir ? `${uri.replace(/\/+$/, '')}/` : uri.replace(/\/+$/, '');
}

export class FakeFile {
  readonly uri: string;
  constructor(...parts: Part[]) {
    this.uri = join(parts, false);
  }
  get name(): string {
    return this.uri.split('/').pop() ?? '';
  }
  get exists(): boolean {
    return fakeFs.files.has(this.uri);
  }
  delete(): void {
    if (fakeFs.failDeletes) throw new Error('delete failed');
    if (!fakeFs.files.delete(this.uri)) throw new Error(`not found: ${this.uri}`);
    fakeFs.deleted.push(this.uri);
  }
  bytes(): Promise<Uint8Array> {
    const data = fakeFs.files.get(this.uri);
    return data ? Promise.resolve(data) : Promise.reject(new Error(`not found: ${this.uri}`));
  }
  copy(destination: FakeFile): Promise<void> {
    const data = fakeFs.files.get(this.uri);
    if (!data) return Promise.reject(new Error(`not found: ${this.uri}`));
    fakeFs.files.set(destination.uri, data);
    return Promise.resolve();
  }
  write(data: Uint8Array | string): Promise<void> {
    fakeFs.files.set(this.uri, typeof data === 'string' ? new TextEncoder().encode(data) : data);
    return Promise.resolve();
  }
}

export class FakeDirectory {
  readonly uri: string;
  constructor(...parts: Part[]) {
    this.uri = join(parts, true);
  }
  get exists(): boolean {
    for (const uri of fakeFs.files.keys()) if (uri.startsWith(this.uri)) return true;
    return false;
  }
  create(): void {
    // Folders exist implicitly in the fake.
  }
  delete(): void {
    if (fakeFs.failDeletes) throw new Error('delete failed');
    for (const uri of [...fakeFs.files.keys()]) {
      if (uri.startsWith(this.uri)) {
        fakeFs.files.delete(uri);
        fakeFs.deleted.push(uri);
      }
    }
  }
  list(): (FakeDirectory | FakeFile)[] {
    const children = new Map<string, FakeDirectory | FakeFile>();
    for (const uri of fakeFs.files.keys()) {
      if (!uri.startsWith(this.uri)) continue;
      const rest = uri.slice(this.uri.length);
      const [head, ...tail] = rest.split('/');
      if (!head) continue;
      if (tail.length > 0) children.set(head, new FakeDirectory(this.uri, head));
      else children.set(head, new FakeFile(this.uri, head));
    }
    return [...children.values()];
  }
}

/** The jest.mock factory result for 'expo-file-system'. */
export function fakeExpoFileSystem() {
  return { File: FakeFile, Directory: FakeDirectory, Paths: { cache: new FakeDirectory(FAKE_CACHE_ROOT), document: new FakeDirectory('file:///data/app/files/') } };
}
