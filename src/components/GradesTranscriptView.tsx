import { useEffect, useMemo, useState } from 'preact/hooks';
import { computeWhatIfGpa, GRADE_POINTS, parseGrades, parseTranscript } from '../lib/parsers';
import type { GradesData, TranscriptTerm } from '../lib/parsers/types';
import { parseHtmlDocument, safeFetchHtml } from '../lib/safety';

interface GradesTranscriptViewProps {
  mode: 'grades' | 'transcript';
  initialGrades?: GradesData;
  initialTranscript?: TranscriptTerm[];
}

const SIM_OPTIONS = ['', 'A', 'B', 'C', 'D', 'F', 'S'];

export function GradesTranscriptView({ mode, initialGrades, initialTranscript }: GradesTranscriptViewProps) {
  const [grades, setGrades] = useState<GradesData | null>(initialGrades || null);
  const [terms, setTerms] = useState<TranscriptTerm[]>(initialTranscript || []);
  const [simGrades, setSimGrades] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'whatif' | 'transcript'>(mode === 'grades' ? 'whatif' : 'transcript');
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!initialTranscript) {
        try {
          const html = await safeFetchHtml('/info/p3/STTRANS.php?P3PROG=STU_STTRANS');
          if (alive) setTerms(parseTranscript(parseHtmlDocument(html)));
        } catch {
          // Optional
        }
      }
      if (!initialGrades) {
        try {
          const html = await safeFetchHtml('/info/p3/GRADES.php?P3PROG=GRADES');
          if (alive) setGrades(parseGrades(parseHtmlDocument(html)));
        } catch {
          // Optional
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [initialGrades, initialTranscript]);

  useEffect(() => {
    if (!grades) return;
    const init: Record<string, string> = {};
    for (const r of grades.rows) {
      if (r.inferredHours > 0) {
        init[r.code] = r.finalGrade || (r.midTermGrade && GRADE_POINTS[r.midTermGrade] !== undefined ? r.midTermGrade : 'A');
      }
    }
    setSimGrades((prev) => (Object.keys(prev).length ? prev : init));
  }, [grades]);

  const latestTerm = terms.length ? terms[terms.length - 1] : null;
  const projection = useMemo(() => {
    if (!grades) return null;
    return computeWhatIfGpa(grades.rows, simGrades, latestTerm);
  }, [grades, simGrades, latestTerm]);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  // GPA trend chart points (SVG)
  const chartTerms = terms.filter((t) => t.cumGpa > 0);
  const chartW = 640;
  const chartH = 150;
  const padX = 36;
  const padY = 18;
  const xFor = (i: number) =>
    chartTerms.length <= 1 ? chartW / 2 : padX + (i / (chartTerms.length - 1)) * (chartW - padX * 2);
  const yFor = (gpa: number) => padY + ((4.0 - Math.max(0, Math.min(4, gpa))) / 4.0) * (chartH - padY * 2);

  const cumPath = chartTerms.map((t, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${yFor(t.cumGpa)}`).join(' ');
  const semPath = chartTerms.map((t, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${yFor(t.semesterGpa)}`).join(' ');

  const termLabel = (sem: string) => sem.replace('Spring ', 'Sp ').replace('Fall ', 'Fa ').replace('Summer ', 'Su ');

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">{mode === 'grades' ? 'Grades' : 'Unofficial transcript'}</h1>
          <p class="bi-page-sub">
            {grades?.notice || (latestTerm ? `Through ${latestTerm.semester}` : 'Loading your record')}
          </p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn" onClick={() => window.print()}>
            Print
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-grid-4">
        <div class="bi-metric">
          <div class="bi-stat-label">Cumulative GPA</div>
          <div class="bi-stat-value bi-sensitive">{latestTerm ? latestTerm.cumGpa.toFixed(3) : 'None yet'}</div>
          <div class="bi-stat-meta bi-sensitive">
            {latestTerm ? `${latestTerm.cumHoursEarned.toFixed(1)} hours earned` : ''}
          </div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">OBU GPA</div>
          <div class="bi-stat-value bi-sensitive">{latestTerm ? latestTerm.obuGpa.toFixed(3) : 'None yet'}</div>
          <div class="bi-stat-meta bi-sensitive">
            {latestTerm ? `${latestTerm.obuHoursEarned.toFixed(1)} OBU hours` : ''}
          </div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Transfer hours</div>
          <div class="bi-stat-value bi-sensitive">
            {latestTerm ? Math.max(0, latestTerm.cumHoursEarned - latestTerm.obuHoursEarned).toFixed(1) : '0.0'}
          </div>
          <div class="bi-stat-meta">Counted toward your degree</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Chapel credits</div>
          <div class="bi-stat-value">{latestTerm ? latestTerm.chapelCredits : 0}</div>
          <div class="bi-stat-meta">On your transcript</div>
        </div>
      </div>

      <div class="bi-tabs bi-page-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'whatif'}
          class={`bi-tab${tab === 'whatif' ? ' is-active' : ''}`}
          onClick={() => setTab('whatif')}
        >
          This semester
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'transcript'}
          class={`bi-tab${tab === 'transcript' ? ' is-active' : ''}`}
          onClick={() => setTab('transcript')}
        >
          Transcript, {terms.length} {terms.length === 1 ? 'term' : 'terms'}
        </button>
      </div>

      {tab === 'whatif' && (
        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>{grades?.semester || 'Current semester'}</span>
            <span class="bi-muted">Pick a grade per class to see where your GPA lands.</span>
          </h2>

          {projection && (
            <dl class="bi-projection">
              <div>
                <dt>Semester GPA</dt>
                <dd class="bi-sensitive">{projection.semesterGpa.toFixed(3)}</dd>
              </div>
              <div>
                <dt>OBU GPA after</dt>
                <dd class="bi-sensitive">{projection.projectedObuGpa.toFixed(3)}</dd>
              </div>
              <div>
                <dt>Cumulative after</dt>
                <dd class="bi-sensitive">{projection.projectedCumGpa.toFixed(3)}</dd>
              </div>
            </dl>
          )}

          {grades && grades.rows.length > 0 ? (
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Instructor</th>
                    <th class="num">Hours</th>
                    <th>Midterm</th>
                    <th>Final</th>
                    <th>If I get</th>
                  </tr>
                </thead>
                <tbody>
                  {grades.rows.map((r) => (
                    <tr key={r.seq + r.code}>
                      <td>
                        <div class="bi-strong">{r.code}</div>
                        <div class="bi-cell-sub">{r.title}</div>
                      </td>
                      <td>{r.instructor}</td>
                      <td class="num">{r.inferredHours.toFixed(1)}</td>
                      <td class="bi-sensitive">{r.midTermGrade || <span class="bi-muted">None</span>}</td>
                      <td class="bi-sensitive bi-strong">
                        {r.finalGrade || <span class="bi-state">Not posted</span>}
                      </td>
                      <td>
                        {r.inferredHours > 0 ? (
                          <select
                            class="bi-select-sm"
                            aria-label={`Grade to assume for ${r.code}`}
                            value={simGrades[r.code] ?? ''}
                            onChange={(e) =>
                              setSimGrades((prev) => ({
                                ...prev,
                                [r.code]: (e.target as HTMLSelectElement).value,
                              }))
                            }
                          >
                            {SIM_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt || 'Leave out'}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span class="bi-muted bi-small">0 hours</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="bi-muted">No grades for this semester yet.</p>
          )}
        </section>
      )}

      {tab === 'transcript' && (
        <>
          {chartTerms.length >= 2 && (
            <section class="bi-card">
              <h2 class="bi-card-title">
                <span>GPA by term</span>
                <span class="bi-chart-key">
                  <span class="bi-key-solid" aria-hidden="true" /> Cumulative
                  <span class="bi-key-dash" aria-hidden="true" /> Semester
                </span>
              </h2>
              <svg
                class="bi-gpa-chart"
                viewBox={`0 0 ${chartW} ${chartH}`}
                role="img"
                aria-label={`Cumulative GPA from ${chartTerms[0].cumGpa.toFixed(2)} to ${chartTerms[chartTerms.length - 1].cumGpa.toFixed(2)}`}
              >
                {[4.0, 3.0, 2.0].map((g) => (
                  <g key={g}>
                    <line x1={padX} x2={chartW - padX} y1={yFor(g)} y2={yFor(g)} stroke="var(--bi-line)" />
                    <text x={8} y={yFor(g) + 4} font-size="10" fill="var(--bi-muted)">
                      {g.toFixed(1)}
                    </text>
                  </g>
                ))}
                <path d={semPath} fill="none" stroke="var(--bi-muted)" stroke-width="1.5" stroke-dasharray="4 4" />
                <path d={cumPath} fill="none" stroke="var(--bi-text)" stroke-width="2" />
                {chartTerms.map((t, i) => (
                  <g key={t.semester + i}>
                    <circle cx={xFor(i)} cy={yFor(t.cumGpa)} r="3.5" fill="var(--bi-text)">
                      <title>{`${t.semester}: ${t.cumGpa.toFixed(3)} cumulative, ${t.semesterGpa.toFixed(3)} semester`}</title>
                    </circle>
                    <text x={xFor(i)} y={chartH - 3} text-anchor="middle" font-size="9.5" fill="var(--bi-muted)">
                      {termLabel(t.semester)}
                    </text>
                  </g>
                ))}
              </svg>
            </section>
          )}

          {[...terms].reverse().map((t, idx) => (
            <section key={`${t.semester}-${idx}`} class="bi-card">
              <h2 class="bi-card-title">
                <span>
                  {t.semester} <span class="bi-muted bi-term-inst">{t.institution}</span>
                </span>
                <span class="bi-muted bi-sensitive">
                  {t.semesterGpa.toFixed(3)} GPA, {t.semesterHoursEarned.toFixed(1)} hours
                </span>
              </h2>
              <div class="bi-table-wrap">
                <table class="bi-table">
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th>Title</th>
                      <th class="num">Earned</th>
                      <th>Grade</th>
                      <th class="num">Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.courses.map((c, ci) => (
                      <tr key={`${c.code}-${ci}`}>
                        <td class="bi-nowrap">
                          <span class="bi-strong">{c.code}</span>
                          {c.flag === 'T' && <span class="bi-state"> Transfer</span>}
                        </td>
                        <td>{c.title}</td>
                        <td class="num">{c.earned.toFixed(1)}</td>
                        <td class="bi-sensitive bi-strong">{c.grade}</td>
                        <td class="num bi-sensitive">{c.qualityPoints.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
