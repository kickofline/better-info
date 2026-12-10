/**
 * Strictly read-only network layer for Better INFO.
 *
 * HARD SAFETY INVARIANT:
 * - Only GET requests are permitted.
 * - Only explicitly allowlisted read-only OBU INFO PHP routes may be fetched.
 * - Concurrency is capped (max 2 in-flight requests).
 * - Responses are cached in-memory only (never persisted to sessionStorage/localStorage)
 *   so authenticated student records are automatically cleared on logout or page reload.
 */

export const READ_ONLY_ROUTE_ALLOWLIST = new Set([
  '/info/p3/p4lmenu.php',
  '/info/p3/landingpage.php',
  '/info/p3/dplist.php',
  '/info/p3/dplan.php',
  '/info/p3/stusched.php',
  '/info/p3/classsched.php',
  '/info/p3/grades.php',
  '/info/p3/sttrans.php',
  '/info/p3/genacademic.php',
  '/info/p3/subsheet.php',
  '/info/p3/stuservinfo.php',
  '/info/p3/uspsbox.php',
  '/info/p3/stuprofile.php',
  '/info/p3/fininfo.php',
  '/info/p3/regbill.php',
  '/info/p3/p3calendar.php',
  '/info/p3/jobboard.php',
  '/info/p3/ws_stuhours.php',
  '/info/p3/ws_stuhrssummary.php',
]);

const FORBIDDEN_QUERY_TASKS = new Set([
  'delete',
  'save',
  'update',
  'submit',
  'copy',
  'edit',
  'add',
  'drop',
  'register',
  'vote',
  'refresh',
]);

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CONCURRENCY = 2;

let activeCount = 0;
const queue: Array<() => void> = [];
const inFlight = new Map<string, Promise<string>>();
const memoryCache = new Map<string, { ts: number; html: string }>();

export class ReadOnlyViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReadOnlyViolationError';
  }
}

export function assertReadOnlyUrl(rawUrl: string, baseOrigin: string = location.origin): URL {
  const url = new URL(rawUrl, baseOrigin);

  if (url.origin !== baseOrigin) {
    throw new ReadOnlyViolationError(`Cross-origin fetch blocked: ${url.origin}`);
  }

  const normalizedPath = url.pathname.toLowerCase();
  if (!READ_ONLY_ROUTE_ALLOWLIST.has(normalizedPath)) {
    throw new ReadOnlyViolationError(`Route not in read-only allowlist: ${url.pathname}`);
  }

  const taskParam = (url.searchParams.get('task') || '').trim().toLowerCase();
  if (taskParam && FORBIDDEN_QUERY_TASKS.has(taskParam)) {
    throw new ReadOnlyViolationError(`Mutating or refresh task param blocked: task=${taskParam}`);
  }

  return url;
}

/**
 * Canonicalizes a portal route for safe deep-linking/replay.
 * Strips forbidden `task` params (e.g. `task=Refresh` on DPLAN.php) and returns
 * null if the route is not an allowlisted same-origin read-only page.
 */
export function sanitizeReadOnlyRoute(rawUrl: string, baseOrigin: string = location.origin): string | null {
  try {
    const url = new URL(rawUrl, baseOrigin);
    if (url.origin !== baseOrigin) return null;
    const normalizedPath = url.pathname.toLowerCase();
    if (!READ_ONLY_ROUTE_ALLOWLIST.has(normalizedPath)) return null;

    const taskParam = (url.searchParams.get('task') || '').trim().toLowerCase();
    if (taskParam && FORBIDDEN_QUERY_TASKS.has(taskParam)) {
      url.searchParams.delete('task');
      url.searchParams.delete('rnd');
    }
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

function acquireSlot(): Promise<void> {
  if (activeCount < MAX_CONCURRENCY) {
    activeCount++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    queue.push(() => {
      activeCount++;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeCount = Math.max(0, activeCount - 1);
  const next = queue.shift();
  if (next) next();
}

export interface SafeFetchOptions {
  ttlMs?: number;
  forceRefresh?: boolean;
  baseOrigin?: string;
}

export function clearSafeFetchCache(): void {
  memoryCache.clear();
}

export async function safeFetchHtml(rawUrl: string, opts: SafeFetchOptions = {}): Promise<string> {
  const baseOrigin = opts.baseOrigin ?? (typeof location !== 'undefined' ? location.origin : 'https://info.obu.edu');
  const url = assertReadOnlyUrl(rawUrl, baseOrigin);
  const key = url.pathname + url.search;
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;

  if (!opts.forceRefresh) {
    const cached = memoryCache.get(key);
    if (cached && Date.now() - cached.ts < ttlMs) {
      return cached.html;
    }
  }

  const existing = inFlight.get(key);
  if (existing) return existing;

  const task = (async () => {
    await acquireSlot();
    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching ${key}`);
      }
      const html = await res.text();
      memoryCache.set(key, { ts: Date.now(), html });
      return html;
    } finally {
      releaseSlot();
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, task);
  return task;
}

export function parseHtmlDocument(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}
