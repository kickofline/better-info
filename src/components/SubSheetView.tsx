import { useMemo, useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import type { SubstitutionItem } from '../lib/parsers/types';

function formatCategoryHeading(raw: string): string {
  const cleaned = raw.trim().replace(/\s*-\s+/g, ': ').replace(/\s+/g, ' ');
  if (!cleaned) return 'General';
  // Convert ALL-CAPS OBU headings like "FLEX CORE- APPLIED (1 OF 2)" to sentence case
  const lower = cleaned.toLowerCase();
  const titled = lower.charAt(0).toUpperCase() + lower.slice(1);
  return titled.replace(/\bobu\b/gi, 'OBU').replace(/\bu\.s\.\b/gi, 'U.S.');
}

export function SubSheetView({ items }: { items: SubstitutionItem[] }) {
  const [query, setQuery] = useState('');
  const [onlySubstituted, setOnlySubstituted] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const substitutedCount = useMemo(
    () => items.filter((i) => i.substitutionInfo.trim().length > 0).length,
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (onlySubstituted && !it.substitutionInfo.trim()) return false;
      if (q) {
        const hay = `${it.code} ${it.title} ${it.category} ${it.substitutionInfo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, query, onlySubstituted]);

  const grouped = useMemo(() => {
    const map = new Map<string, SubstitutionItem[]>();
    for (const it of filtered) {
      const cat = it.category || 'General';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(it);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">SubSheet</h1>
          <p class="bi-page-sub">
            {substitutedCount} course substitutions on file across {items.length} listed requirements.
          </p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/DPLIST.php?P3PROG=STU_DPLIST')}>
            Degree plan
          </button>
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/CLSSUB.php?P3PROG=CLSSUB')}>
            Substitution form
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-cs-toolbar">
        <input
          class="bi-input"
          type="search"
          placeholder="Search course code, title, or substitution"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          style={{ flex: '1 1 240px' }}
        />
        <label class="bi-check-label">
          <input
            type="checkbox"
            checked={onlySubstituted}
            onChange={(e) => setOnlySubstituted((e.target as HTMLInputElement).checked)}
          />
          <span>Substituted only ({substitutedCount})</span>
        </label>
      </div>

      {grouped.length === 0 ? (
        <section class="bi-card">
          <p class="bi-muted">No matching SubSheet rows.</p>
        </section>
      ) : (
        <div class="bi-stack">
          {grouped.map(([category, rows]) => (
            <section key={category} class="bi-card">
              <h2 class="bi-card-title">
                <span>{formatCategoryHeading(category)}</span>
                <span class="bi-muted">
                  {rows.length} {rows.length === 1 ? 'row' : 'rows'}
                </span>
              </h2>
              <div class="bi-table-wrap">
                <table class="bi-table">
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th>Requirement</th>
                      <th>Substitution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, idx) => (
                      <tr key={`${r.code}-${idx}`}>
                        <td class="bi-mono bi-strong bi-nowrap">{r.dept ? r.code : 'Option'}</td>
                        <td>{r.title}</td>
                        <td>
                          {r.substitutionInfo ? (
                            <span class="bi-ok">{r.substitutionInfo}</span>
                          ) : (
                            <span class="bi-muted">None</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
