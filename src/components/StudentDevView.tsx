import { useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import type { CampusStatus } from '../lib/parsers/types';

export function StudentDevView({ campus }: { campus: CampusStatus }) {
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Housing and chapel</h1>
          <p class="bi-page-sub">Records on file with the Student Development office.</p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/HOUSCONTRACTS.php?P3PROG=HOUSCONTRACTS')}>
            Housing contract
          </button>
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE')}>
            My profile
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-grid-4">
        <div class="bi-metric">
          <div class="bi-stat-label">Residence hall</div>
          <div class="bi-stat-value bi-sensitive" style={{ fontSize: '1.25rem' }}>
            {campus.residenceHall || 'Off campus'}
          </div>
          <div class="bi-stat-meta bi-sensitive">{campus.roomNumber || 'No room listed'}</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Roommate</div>
          <div class="bi-stat-value bi-sensitive" style={{ fontSize: '1.25rem' }}>
            {campus.roommate || 'None listed'}
          </div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Chapel seat</div>
          <div class="bi-stat-value bi-sensitive" style={{ fontSize: '1.25rem' }}>
            {campus.chapelSeat || 'Unassigned'}
          </div>
          <div class="bi-stat-meta">JPAC seating</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Chapel record</div>
          <div class="bi-stat-value">{campus.chapelCredits} credits</div>
          <div class="bi-stat-meta">
            {campus.chapelAbsences} absences
            {campus.chapelAbsencesAsOf ? ` as of ${campus.chapelAbsencesAsOf}` : ''}
          </div>
        </div>
      </div>

      <section class="bi-card">
        <h2 class="bi-card-title">
          <span>JPAC seating layout</span>
          <span class="bi-muted">Contact Student Development to correct records</span>
        </h2>
        <div style={{ overflowX: 'auto' }}>
          <img
            src="/icons2/JPACPic.jpg"
            alt="JPAC chapel seating layout"
            style={{ maxWidth: '100%', height: 'auto', display: 'block', borderRadius: '8px' }}
          />
        </div>
      </section>
    </div>
  );
}
