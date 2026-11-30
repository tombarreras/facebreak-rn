// Main-only cache pruning (009 FR-034, FR-035; contracts/ci-amendments.md "Prune step"; research R-8).
// Deletes the repository's GitHub Actions caches that
// - start with one of the owned prefixes and are not one of the kept keys (superseded main caches), or
// - belong to any ref other than refs/heads/main (feature-branch caches), except setup-node's npm
//   caches, which setup-node manages itself.
// Prints what it deleted and the total size before and after. Any API failure is a warning: pruning
// never fails the job.
//
//   node scripts/ci/prune-caches.ts --keep <key>[,<key>...] --prefixes <prefix>[,<prefix>...]
//
// Environment: GH_TOKEN (the job's token, with actions: write), GITHUB_REPOSITORY, GITHUB_API_URL.
import { parseArgs } from 'node:util';

export interface ActionsCache {
  readonly id: number;
  readonly ref: string;
  readonly key: string;
  readonly size_in_bytes: number;
}

export interface PruneOptions {
  readonly keep: readonly string[];
  readonly prefixes: readonly string[];
}

export const MAIN_REF = 'refs/heads/main';
/** setup-node's npm cache keys (node-cache-<os>-<arch>-npm-<hash>): never pruned here. */
export const SETUP_NODE_PREFIX = 'node-cache-';

export type Fetch = (url: string, init: { method: string; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The caches to delete, with the reason for each. */
export function cachesToDelete(caches: readonly ActionsCache[], options: PruneOptions): { cache: ActionsCache; reason: string }[] {
  const out: { cache: ActionsCache; reason: string }[] = [];
  for (const cache of caches) {
    if (cache.key.startsWith(SETUP_NODE_PREFIX)) continue;
    if (cache.ref !== MAIN_REF) {
      out.push({ cache, reason: `ref ${cache.ref} is not main` });
    } else if (options.prefixes.some((p) => cache.key.startsWith(p)) && !options.keep.includes(cache.key)) {
      out.push({ cache, reason: 'superseded on main' });
    }
  }
  return out;
}

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(2)} GB`;
const total = (caches: readonly ActionsCache[]) => caches.reduce((n, c) => n + c.size_in_bytes, 0);

export interface PruneDeps {
  readonly fetch: Fetch;
  readonly token: string;
  readonly repository: string;
  readonly apiUrl?: string;
  readonly log: (line: string) => void;
}

async function listCaches(deps: PruneDeps): Promise<ActionsCache[]> {
  const api = deps.apiUrl ?? 'https://api.github.com';
  const headers = { Authorization: `Bearer ${deps.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const caches: ActionsCache[] = [];
  for (let page = 1; page <= 50; page++) {
    const response = await deps.fetch(`${api}/repos/${deps.repository}/actions/caches?per_page=100&page=${page}`, { method: 'GET', headers });
    if (!response.ok) throw new Error(`listing caches returned HTTP ${response.status}`);
    const body = (await response.json()) as { total_count?: number; actions_caches?: ActionsCache[] };
    const batch = body.actions_caches ?? [];
    caches.push(...batch);
    if (batch.length < 100 || caches.length >= (body.total_count ?? 0)) break;
  }
  return caches;
}

/** Prunes and returns the exit code (always 0: failures are warnings). */
export async function prune(options: PruneOptions, deps: PruneDeps): Promise<0> {
  try {
    const caches = await listCaches(deps);
    const doomed = cachesToDelete(caches, options);
    const api = deps.apiUrl ?? 'https://api.github.com';
    const headers = { Authorization: `Bearer ${deps.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    deps.log(`prune-caches: ${caches.length} caches, ${gb(total(caches))} before; keeping ${options.keep.join(', ') || '(none)'}`);
    const deleted: ActionsCache[] = [];
    for (const { cache, reason } of doomed) {
      const response = await deps.fetch(`${api}/repos/${deps.repository}/actions/caches/${cache.id}`, { method: 'DELETE', headers });
      if (response.ok || response.status === 404) {
        deleted.push(cache);
        deps.log(`prune-caches: deleted ${cache.key} (${cache.ref}, ${gb(cache.size_in_bytes)}): ${reason}`);
      } else {
        deps.log(`::warning title=prune-caches::could not delete ${cache.key} (HTTP ${response.status})`);
      }
    }
    const after = caches.filter((c) => !deleted.includes(c));
    deps.log(`prune-caches: deleted ${deleted.length}; ${after.length} caches, ${gb(total(after))} after`);
  } catch (error) {
    deps.log(`::warning title=prune-caches::${error instanceof Error ? error.message : String(error)}; caches were not pruned`);
  }
  return 0;
}

const list = (value: string | undefined) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

if (import.meta.main) {
  const { values } = parseArgs({ options: { keep: { type: 'string' }, prefixes: { type: 'string' } }, strict: true });
  const token = process.env.GH_TOKEN ?? '';
  const repository = process.env.GITHUB_REPOSITORY ?? '';
  if (!token || !repository) {
    console.log('::warning title=prune-caches::GH_TOKEN or GITHUB_REPOSITORY is not set; caches were not pruned');
  } else {
    void prune(
      { keep: list(values.keep), prefixes: list(values.prefixes) },
      { fetch: (url, init) => fetch(url, init), token, repository, ...(process.env.GITHUB_API_URL ? { apiUrl: process.env.GITHUB_API_URL } : {}), log: (line) => console.log(line) },
    );
  }
}
