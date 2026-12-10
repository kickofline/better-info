const ALLOWED_CATALOG_YEARS = new Set(['2025-26', '2026-27']);
const catalogJsonCache = new Map<string, Promise<unknown>>();

function loadCatalogInBackground(year: string): Promise<unknown> {
  const cached = catalogJsonCache.get(year);
  if (cached) return cached;
  const task = (async () => {
    const url = chrome.runtime.getURL(`data/catalog-${year}.json`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
    return await res.json();
  })();
  task.catch(() => catalogJsonCache.delete(year));
  catalogJsonCache.set(year, task);
  return task;
}

export default defineBackground(() => {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object' || message.type !== 'bi:getCatalog') {
      return false;
    }
    const year = typeof message.year === 'string' ? message.year : '';
    if (!ALLOWED_CATALOG_YEARS.has(year)) {
      sendResponse({ ok: false, error: `Unsupported catalog year: ${year}` });
      return false;
    }
    loadCatalogInBackground(year)
      .then((bundle) => sendResponse({ ok: true, bundle }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) })
      );
    return true;
  });
});
