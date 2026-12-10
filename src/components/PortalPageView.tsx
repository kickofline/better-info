import { useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import type { PortalRouteMeta } from '../lib/pageRegistry';
import { sentenceCase } from '../lib/text';

interface PortalPageViewProps {
  meta: PortalRouteMeta | null;
  fallbackTitle: string;
}

/**
 * Custom course-planner-styled header and contextual bar for every INFO form,
 * financial aid, housing, RSVP, survey, and account page.
 * Leaves the live WebSmart <form> DOM untouched in-place below (styled as a .sheet card)
 * so every legacy input, hidden field, validation handler, and submit keeps working.
 */
export function PortalPageView({ meta, fallbackTitle }: PortalPageViewProps) {
  const [stockMode, setStockMode] = useState(false);

  const toggleStock = () => {
    const next = !stockMode;
    setStockMode(next);
    document.documentElement.classList.toggle('bi-portal-sheet', !next);
    document.documentElement.classList.toggle('bi-active', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const title = meta?.title || sentenceCase(fallbackTitle || 'Ouachita INFO');
  const subtitle = meta?.subtitle || '';

  return (
    <div class="bi-root bi-portal-header-wrap">
      <div class="bi-page-head" style={{ marginBottom: '0.75rem' }}>
        <div>
          {meta?.category && <div class="bi-small bi-muted" style={{ marginBottom: '0.2rem' }}>{meta.category}</div>}
          <h1 class="bi-page-title">{title}</h1>
          {subtitle && <p class="bi-page-sub">{subtitle}</p>}
        </div>

        <div class="bi-actions-row">
          {meta?.related.map((rel) => (
            <button key={rel.href} type="button" class="bi-btn" onClick={() => nav(rel.href)}>
              {rel.label}
            </button>
          ))}
          {meta?.printable && (
            <button type="button" class="bi-btn" onClick={() => window.print()}>
              Print
            </button>
          )}
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleStock}>
            {stockMode ? 'Use Better INFO layout' : 'Show OBU page'}
          </button>
        </div>
      </div>

      {meta?.isLiveForm && !stockMode && (
        <div class="bi-portal-form-note">
          Live OBU form. Changes submitted below go straight to Ouachita INFO.
        </div>
      )}
    </div>
  );
}
