import type { ActionsCache, Fetch } from './prune-caches.ts';
import { cachesToDelete, prune } from './prune-caches.ts';

const GB = 1024 ** 3;
const cache = (id: number, key: string, ref = 'refs/heads/main', size = GB): ActionsCache => ({ id, key, ref, size_in_bytes: size });

describe('cachesToDelete (009 FR-034, FR-035)', () => {
  const options = { keep: ['gradle-Linux-abc', 'ccache-Linux-abc'], prefixes: ['gradle-Linux-', 'ccache-Linux-'] };

  it('keeps the current main caches and deletes superseded ones with owned prefixes', () => {
    const caches = [cache(1, 'gradle-Linux-abc'), cache(2, 'gradle-Linux-old'), cache(3, 'ccache-Linux-abc'), cache(4, 'ccache-Linux-123456')];
    expect(cachesToDelete(caches, options).map((d) => [d.cache.id, d.reason])).toEqual([
      [2, 'superseded on main'],
      [4, 'superseded on main'],
    ]);
  });

  it('deletes every cache of another ref, except setup-node npm caches', () => {
    const caches = [cache(1, 'ccache-Linux-999', 'refs/pull/7/merge'), cache(2, 'ios-ccache-x', 'refs/heads/feature'), cache(3, 'node-cache-Linux-x64-npm-abc', 'refs/pull/7/merge')];
    expect(cachesToDelete(caches, options).map((d) => [d.cache.id, d.reason])).toEqual([
      [1, 'ref refs/pull/7/merge is not main'],
      [2, 'ref refs/heads/feature is not main'],
    ]);
  });

  it('leaves main caches with prefixes it does not own', () => {
    expect(cachesToDelete([cache(1, 'ios-ccache-26.6-x86_64-abc')], options)).toEqual([]);
  });
});

describe('prune', () => {
  function fakeApi(pages: ActionsCache[][], failList = false) {
    const calls: { url: string; method: string }[] = [];
    const fetch: Fetch = (url, init) => {
      calls.push({ url, method: init.method });
      if (init.method === 'GET') {
        if (failList) return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
        const page = Number(/[?&]page=(\d+)/.exec(url)?.[1] ?? '1');
        const total = pages.reduce((n, p) => n + p.length, 0);
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ total_count: total, actions_caches: pages[page - 1] ?? [] }) });
      }
      return Promise.resolve({ ok: true, status: 204, json: () => Promise.resolve({}) });
    };
    return { fetch, calls };
  }

  it('lists every page, deletes, and prints the deleted keys and the total size before and after', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => cache(i + 1, `node-cache-Linux-x64-npm-${i}`, 'refs/heads/main', 0));
    const page2 = [cache(200, 'gradle-Linux-abc'), cache(201, 'gradle-Linux-old', 'refs/heads/main', 2 * GB), cache(202, 'ccache-Linux-1', 'refs/pull/3/merge', GB)];
    const { fetch, calls } = fakeApi([page1, page2]);
    const lines: string[] = [];
    const code = await prune({ keep: ['gradle-Linux-abc'], prefixes: ['gradle-Linux-', 'ccache-Linux-'] }, { fetch, token: 't', repository: 'o/r', log: (l) => lines.push(l) });
    expect(code).toBe(0);
    expect(calls.filter((c) => c.method === 'GET').map((c) => c.url)).toEqual([
      'https://api.github.com/repos/o/r/actions/caches?per_page=100&page=1',
      'https://api.github.com/repos/o/r/actions/caches?per_page=100&page=2',
    ]);
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual([
      'https://api.github.com/repos/o/r/actions/caches/201',
      'https://api.github.com/repos/o/r/actions/caches/202',
    ]);
    expect(lines[0]).toBe('prune-caches: 103 caches, 4.00 GB before; keeping gradle-Linux-abc');
    expect(lines).toContain('prune-caches: deleted gradle-Linux-old (refs/heads/main, 2.00 GB): superseded on main');
    expect(lines.at(-1)).toBe('prune-caches: deleted 2; 101 caches, 1.00 GB after');
  });

  it('warns and exits 0 when the API fails', async () => {
    const { fetch } = fakeApi([], true);
    const lines: string[] = [];
    const code = await prune({ keep: [], prefixes: ['gradle-'] }, { fetch, token: 't', repository: 'o/r', log: (l) => lines.push(l) });
    expect(code).toBe(0);
    expect(lines).toEqual(['::warning title=prune-caches::listing caches returned HTTP 500; caches were not pruned']);
  });
});
