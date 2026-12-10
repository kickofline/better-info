import { useEffect, useState } from 'preact/hooks';
import { formatMinutes, getNextClassToday } from '../lib/ics';
import { postToShell } from '../lib/messaging';
import {
  parseCampusStatus,
  parseFinancialInfo,
  parseGeneralAcademic,
  parseStudentSchedule,
  parseTranscript,
} from '../lib/parsers';
import type { AcademicStatus, CampusStatus, FinancialSummary, SemesterSchedule, TranscriptTerm } from '../lib/parsers/types';
import { swatchClass } from '../lib/palette';
import { parseHtmlDocument, safeFetchHtml } from '../lib/safety';

interface DashboardData {
  schedules: SemesterSchedule[];
  academic: AcademicStatus | null;
  campus: CampusStatus | null;
  finance: FinancialSummary | null;
  latestTerm: TranscriptTerm | null;
}

interface LegacyLists {
  messages: string[];
  announcements: string[];
  billboard: Array<{ text: string; link?: string }>;
  tools: Array<{ label: string; desc: string; href: string }>;
}

function parseLegacyLanding(doc: Document): LegacyLists {
  const getListAfterHeading = (name: string): HTMLElement | null => {
    const h2 = Array.from(doc.querySelectorAll('h2')).find(
      (el) => el.textContent?.trim().toLowerCase() === name.toLowerCase()
    );
    return (h2?.parentElement?.querySelector('ul') as HTMLElement | null) || null;
  };

  const readTexts = (ul: HTMLElement | null) =>
    ul ? Array.from(ul.querySelectorAll('li')).map((li) => li.textContent?.trim().replace(/\s+/g, ' ') || '').filter(Boolean) : [];

  const toolsUl = getListAfterHeading('Tools');
  const tools = toolsUl
    ? Array.from(toolsUl.querySelectorAll('li')).map((li) => {
        const a = li.querySelector('a');
        const label = a?.textContent?.trim() || '';
        const href = a?.getAttribute('href') || '#';
        const full = li.textContent?.trim().replace(/\s+/g, ' ') || '';
        const desc = full.replace(label, '').replace(/^\s*-\s*/, '').trim();
        return { label, desc, href };
      }).filter((t) => t.label)
    : [];

  const billboardUl = getListAfterHeading('Billboard');
  const billboard = billboardUl
    ? Array.from(billboardUl.querySelectorAll('li')).map((li) => ({
        text: li.textContent?.trim().replace(/\s+/g, ' ') || '',
        link: li.querySelector('a[href*="Billboard"]')?.getAttribute('href') || undefined,
      })).filter((b) => b.text)
    : [];

  return {
    messages: readTexts(getListAfterHeading('Messages')),
    announcements: readTexts(getListAfterHeading('Announcements')),
    billboard,
    tools,
  };
}

export function DashboardView({ sourceDoc }: { sourceDoc: Document }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealCombo, setRevealCombo] = useState(false);
  const [revealWifi, setRevealWifi] = useState(false);
  const [copied, setCopied] = useState('');
  const [showLegacy, setShowLegacy] = useState(false);

  const legacy = parseLegacyLanding(sourceDoc);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [schedHtml, acadHtml, servHtml, uspsHtml, profHtml, finHtml, transHtml] = await Promise.allSettled([
          safeFetchHtml('/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED'),
          safeFetchHtml('/info/p3/GENACADEMIC.php?P3PROG=GENACADEMIC'),
          safeFetchHtml('/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO'),
          safeFetchHtml('/info/p3/USPSBOX.php?P3PROG=USPSBOX'),
          safeFetchHtml('/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE'),
          safeFetchHtml('/info/p3/FININFO.php?View=Student&P3PROG=STU_FININFO'),
          safeFetchHtml('/info/p3/STTRANS.php?P3PROG=STU_STTRANS'),
        ]);

        if (!alive) return;
        const docOf = (r: PromiseSettledResult<string>) => (r.status === 'fulfilled' ? parseHtmlDocument(r.value) : null);

        const schedules = docOf(schedHtml) ? parseStudentSchedule(docOf(schedHtml)!) : [];
        const academic = docOf(acadHtml) ? parseGeneralAcademic(docOf(acadHtml)!) : null;
        const campus = parseCampusStatus(docOf(servHtml), docOf(uspsHtml), docOf(profHtml));
        const finance = docOf(finHtml) ? parseFinancialInfo(docOf(finHtml)!) : null;
        const terms = docOf(transHtml) ? parseTranscript(docOf(transHtml)!) : [];
        const latestTerm = terms.length ? terms[terms.length - 1] : null;

        setData({ schedules, academic, campus, finance, latestTerm });
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const currentSched = data?.schedules[0] || null;
  const { current: activeClass, next: nextClass } = currentSched
    ? getNextClassToday(currentSched.courses)
    : { current: null, next: null };

  const copyText = (label: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(''), 1800);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const artsPct = data?.academic?.artsRequired
    ? Math.min(100, Math.round((data.academic.artsAttended / data.academic.artsRequired) * 100))
    : 0;

  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const nowClass = activeClass || nextClass;
  const campus = data?.campus || null;
  const placeholder = loading ? 'Loading' : 'Not listed';

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Dashboard</h1>
          <p class="bi-page-sub">
            {[
              data?.academic?.classification,
              currentSched ? `${currentSched.semester}, ${currentSched.totalHours.toFixed(1)} hours` : null,
            ]
              .filter(Boolean)
              .join(', ') || (loading ? 'Loading your term' : 'No current term found')}
          </p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn bi-btn-primary" onClick={() => nav('/info/p3/DPLIST.php?P3PROG=STU_DPLIST')}>
            Degree plan
          </button>
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED')}>
            Class schedule
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={() => setShowLegacy((v) => !v)}>
            {showLegacy ? 'Hide OBU page' : 'OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-grid-4">
        <button type="button" class="bi-metric" onClick={() => nav('/info/p3/STTRANS.php?P3PROG=STU_STTRANS')}>
          <div class="bi-stat-label">Cumulative GPA</div>
          <div class="bi-stat-value bi-sensitive">
            {data?.latestTerm ? data.latestTerm.cumGpa.toFixed(3) : loading ? '...' : 'None yet'}
          </div>
          <div class="bi-stat-meta bi-sensitive">
            {data?.latestTerm
              ? `OBU ${data.latestTerm.obuGpa.toFixed(3)}, ${data.latestTerm.cumHoursEarned.toFixed(0)} hours earned`
              : 'Open transcript'}
          </div>
        </button>

        <button type="button" class="bi-metric" onClick={() => nav('/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO')}>
          <div class="bi-stat-label">Chapel</div>
          <div class="bi-stat-value">{loading ? '...' : `${campus?.chapelCredits ?? 0} credits`}</div>
          <div class="bi-stat-meta">
            {campus
              ? `${campus.chapelAbsences} ${campus.chapelAbsences === 1 ? 'absence' : 'absences'}${campus.chapelSeat ? `, seat ${campus.chapelSeat}` : ''}`
              : placeholder}
          </div>
        </button>

        <button type="button" class="bi-metric" onClick={() => nav('/info/p3/GENACADEMIC.php?P3PROG=GENACADEMIC')}>
          <div class="bi-stat-label">Arts series</div>
          <div class="bi-stat-value">
            {loading ? '...' : `${data?.academic?.artsAttended ?? 0} of ${data?.academic?.artsRequired ?? 12}`}
          </div>
          <div class="bi-progress-track" aria-hidden="true">
            <div class="bi-progress-fill" style={{ width: `${artsPct}%` }} />
          </div>
          <div class="bi-stat-meta">
            {data?.academic?.honorsEvents?.[0] ? `Honors: ${data.academic.honorsEvents[0].summary}` : `${artsPct}% attended`}
          </div>
        </button>

        <button
          type="button"
          class="bi-metric"
          onClick={() => nav('/info/p3/FININFO.php?View=Student&P3PROG=STU_FININFO')}
        >
          <div class="bi-stat-label">Account balance</div>
          <div class="bi-stat-value bi-sensitive">{loading ? '...' : money(data?.finance?.currentBalance ?? 0)}</div>
          <div class="bi-stat-meta">
            {data?.finance?.currentBalance === 0 ? <span class="bi-ok">Paid in full</span> : 'Statements and pre-bill'}
          </div>
        </button>
      </div>

      <div class="bi-grid-2">
        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>{currentSched ? currentSched.semester : 'Classes'}</span>
            <button
              type="button"
              class="bi-btn-link"
              onClick={() => nav('/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED')}
            >
              Week view and .ics
            </button>
          </h2>

          {nowClass && (
            <div class="bi-callout" data-tone="plan">
              <p class="bi-muted bi-small">{activeClass ? 'In class now' : 'Next today'}</p>
              <p>
                <span class="bi-strong">{nowClass.code}</span> {nowClass.title}
              </p>
              <p class="bi-muted">
                {formatMinutes(nowClass.startMin!)}–{formatMinutes(nowClass.endMin!)}
                {nowClass.room ? `, ${nowClass.room}` : ''}
              </p>
            </div>
          )}

          {currentSched ? (
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th class="sw">
                      <span class="bi-sr">Color</span>
                    </th>
                    <th>Course</th>
                    <th>When</th>
                    <th>Room</th>
                  </tr>
                </thead>
                <tbody>
                  {currentSched.courses.map((c, idx) => (
                    <tr key={c.seq + c.code}>
                      <td class="sw">
                        <span class={`bi-swatch ${swatchClass(idx)}`} />
                      </td>
                      <td>
                        <div class="bi-strong">{c.code}</div>
                        <div class="bi-cell-sub">{c.title}</div>
                      </td>
                      <td class="bi-nowrap">
                        {c.days} {c.time}
                      </td>
                      <td>{c.room}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="bi-muted">{loading ? 'Loading your classes.' : 'No classes on your schedule.'}</p>
          )}
        </section>

        <div class="bi-stack">
          <section class="bi-card">
            <h2 class="bi-card-title">
              <span>Campus</span>
              {copied && (
                <span class="bi-ok" role="status">
                  Copied {copied}
                </span>
              )}
            </h2>
            <dl class="bi-facts">
              <div>
                <dt>Residence</dt>
                <dd class="bi-sensitive">
                  {campus?.residenceHall ? `${campus.residenceHall} ${campus.roomNumber || ''}` : placeholder}
                </dd>
                {campus?.roommate && <dd class="bi-cell-sub bi-sensitive">Roommate {campus.roommate}</dd>}
              </div>

              <div>
                <dt>PO box</dt>
                <dd class="bi-sensitive">{campus?.poBoxNumber ? `Box ${campus.poBoxNumber}` : placeholder}</dd>
                {campus?.poBoxCombination?.length ? (
                  <dd>
                    {revealCombo ? (
                      <span class="bi-sensitive">{campus.poBoxCombination.join(' - ')} </span>
                    ) : null}
                    <button type="button" class="bi-btn-link bi-small" onClick={() => setRevealCombo((v) => !v)}>
                      {revealCombo ? 'Hide' : 'Show combination'}
                    </button>
                  </dd>
                ) : null}
              </div>

              {campus?.wifiPassphrase && (
                <div class="wide">
                  <dt>Dorm Wi-Fi, {campus.wifiName || 'OUACHITA'}</dt>
                  <dd class="bi-inline-actions">
                    <code class="bi-mono bi-sensitive">{revealWifi ? campus.wifiPassphrase : '••••••••••••'}</code>
                    <button type="button" class="bi-btn bi-btn-sm" onClick={() => setRevealWifi((v) => !v)}>
                      {revealWifi ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      class="bi-btn bi-btn-sm"
                      onClick={() => copyText('Wi-Fi password', campus.wifiPassphrase)}
                    >
                      Copy
                    </button>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {legacy.tools.length > 0 && (
            <section class="bi-card">
              <h2 class="bi-card-title">
                <span>Campus tools</span>
                <span class="bi-muted">Open in a new tab</span>
              </h2>
              <ul class="bi-dock-grid">
                {legacy.tools.slice(0, 12).map((t) => (
                  <li key={t.label}>
                    <a class="bi-dock-tile" href={t.href} target="_blank" rel="noopener noreferrer" title={t.desc}>
                      <span class="bi-dock-label">{t.label}</span>
                      {t.desc && <span class="bi-dock-desc">{t.desc}</span>}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {(legacy.messages.length > 0 || legacy.announcements.length > 0 || legacy.billboard.length > 0) && (
        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>Notices</span>
            <a href="BILLBOARD.php?fromfile=LandingPage&type=S">All billboard posts</a>
          </h2>
          <ul class="bi-notices">
            {legacy.messages.map((m, i) => (
              <li key={`m-${i}`}>
                <span class="kind">Message</span>
                <span>{m}</span>
              </li>
            ))}
            {legacy.announcements.map((a, i) => (
              <li key={`a-${i}`}>
                <span class="kind">Announcement</span>
                <span>{a}</span>
              </li>
            ))}
            {legacy.billboard.map((b, i) => (
              <li key={`b-${i}`}>
                <span class="kind">Billboard</span>
                <span>{b.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showLegacy && (
        <p class="bi-legacy-reveal">
          <button
            type="button"
            class="bi-btn bi-btn-sm"
            onClick={() => document.documentElement.classList.remove('bi-replaced-view')}
          >
            Show OBU's dashboard below
          </button>
        </p>
      )}
    </div>
  );
}
