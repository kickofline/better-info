import { useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import type { AcademicStatus } from '../lib/parsers/types';

const ARTS_FAQ_URL = 'https://obu.edu/academics/arts-engagement/faq.php';

export function GeneralAcademicView({ academic }: { academic: AcademicStatus }) {
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const artsPct =
    academic.artsRequired > 0 ? Math.min(100, Math.round((academic.artsAttended / academic.artsRequired) * 100)) : 0;
  const remainingArts = Math.max(0, academic.artsRequired - academic.artsAttended);

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">General academic</h1>
          <p class="bi-page-sub">
            {academic.classification ? `${academic.classification}` : 'Academic standing'}
            {academic.firstDegree ? ` · ${academic.firstDegree}` : ''}
          </p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/DPLIST.php?P3PROG=STU_DPLIST')}>
            Degree plan
          </button>
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/STTRANS.php?P3PROG=STU_STTRANS')}>
            Transcript
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-grid-4">
        <div class="bi-metric">
          <div class="bi-stat-label">Classification</div>
          <div class="bi-stat-value">{academic.classification || 'None'}</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Primary degree</div>
          <div class="bi-stat-value" style={{ fontSize: '1.125rem' }}>
            {academic.firstDegree || 'Undeclared'}
          </div>
          {academic.secondDegree && <div class="bi-stat-meta">Second: {academic.secondDegree}</div>}
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Arts engagement</div>
          <div class="bi-stat-value">
            {academic.artsAttended} / {academic.artsRequired}
          </div>
          <div class="bi-progress-track" aria-hidden="true">
            <div class="bi-progress-fill" style={{ width: `${artsPct}%` }} />
          </div>
          <div class="bi-stat-meta">
            {remainingArts === 0 ? <span class="bi-ok">Requirement met</span> : `${remainingArts} remaining`}
          </div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Honors events</div>
          <div class="bi-stat-value">
            {academic.honorsEvents.length > 0 ? academic.honorsEvents[0].summary.split(' ')[0] : 'None'}
          </div>
          <div class="bi-stat-meta">
            {academic.honorsEvents.length > 0
              ? `${academic.honorsEvents[0].semester}: ${academic.honorsEvents[0].summary}`
              : 'No Honors records'}
          </div>
        </div>
      </div>

      <div class="bi-grid-2">
        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>Arts engagement log</span>
            <a href={ARTS_FAQ_URL} target="_blank" rel="noopener noreferrer">
              Program FAQ
            </a>
          </h2>
          {academic.artsBreakdown.length > 0 ? (
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th>Academic year</th>
                    <th>Music</th>
                    <th>Art</th>
                    <th>Theater</th>
                    <th>Survey</th>
                  </tr>
                </thead>
                <tbody>
                  {academic.artsBreakdown.map((row, idx) => (
                    <tr key={`${row.year}-${idx}`}>
                      <td class="bi-strong bi-nowrap">{row.year}</td>
                      <td>{row.music || <span class="bi-muted">0</span>}</td>
                      <td>{row.art || <span class="bi-muted">0</span>}</td>
                      <td>{row.theater || <span class="bi-muted">0</span>}</td>
                      <td>{row.survey || <span class="bi-muted">None</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="bi-muted">No Arts engagement events recorded yet.</p>
          )}
        </section>

        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>Honors events</span>
            <span class="bi-muted">{academic.honorsEvents.length} terms</span>
          </h2>
          {academic.honorsEvents.length > 0 ? (
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th>Semester</th>
                    <th>Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {academic.honorsEvents.map((ev, idx) => (
                    <tr key={`${ev.semester}-${idx}`}>
                      <td class="bi-strong bi-nowrap">{ev.semester}</td>
                      <td>{ev.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="bi-muted">No Honors event records on file.</p>
          )}
        </section>
      </div>
    </div>
  );
}
