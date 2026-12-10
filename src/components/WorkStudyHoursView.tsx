import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import {
  calcHoursBetween,
  isoToObuDate,
  obuToIsoDate,
  parseWorkStudyChangeForm,
} from '../lib/parsers/workstudy';
import type {
  WorkStudyEntry,
  WorkStudyFormMeta,
  WorkStudyHoursData,
  WorkStudySummaryData,
} from '../lib/parsers/types';
import { parseHtmlDocument, safeFetchHtml } from '../lib/safety';

const fmtMoney = (n: number) =>
  '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function entryStatus(e: WorkStudyEntry): { label: string; tone: string } {
  if (e.dateProcessed) return { label: 'Paid', tone: 'bi-ok' };
  if (e.supervisorSignoff) return { label: 'Awaiting payroll', tone: 'bi-plan' };
  if (e.studentSignoff) return { label: 'Awaiting supervisor', tone: 'bi-warn' };
  return { label: 'Needs sign-off', tone: 'bi-bad' };
}

export function WorkStudyHoursView({ data }: { data: WorkStudyHoursData }) {
  const [showRaw, setShowRaw] = useState(false);
  const [tab, setTab] = useState<'entries' | 'periods'>('entries');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  // Inline real Add / Edit hours form state
  const [formOpen, setFormOpen] = useState(Boolean(data.activeForm));
  const [formMeta, setFormMeta] = useState<WorkStudyFormMeta | null>(data.activeForm);
  const [loadingForm, setLoadingForm] = useState(false);
  const [formError, setFormError] = useState('');

  const [dateIso, setDateIso] = useState(() =>
    data.activeForm?.dateValue ? obuToIsoDate(data.activeForm.dateValue) || todayIso() : todayIso()
  );
  const [inputMode, setInputMode] = useState<'decimal' | 'clock'>('decimal');
  const [hoursStr, setHoursStr] = useState(() => data.activeForm?.hoursValue || '');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const nativeFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (inputMode === 'clock') {
      const calc = calcHoursBetween(startTime, endTime);
      setHoursStr(calc !== null ? calc.toFixed(2) : '');
    }
  }, [inputMode, startTime, endTime]);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const openAddForm = async () => {
    setFormOpen(true);
    setFormError('');
    if (formMeta) return;
    setLoadingForm(true);
    try {
      const html = await safeFetchHtml('/info/p3/WS_StuHours.php?task=beginmanage&mode=Add', {
        forceRefresh: true,
      });
      const parsed = parseWorkStudyChangeForm(parseHtmlDocument(html));
      if (!parsed) {
        setFormError('Could not load OBU time entry fields. Use Show OBU page to add time.');
      } else {
        setFormMeta(parsed);
      }
    } catch {
      setFormError('Could not load OBU time entry fields. Use Show OBU page to add time.');
    } finally {
      setLoadingForm(false);
    }
  };

  const parsedHours = Number(hoursStr);
  const validHours = Number.isFinite(parsedHours) && parsedHours > 0 && parsedHours <= 25;
  const obuDate = isoToObuDate(dateIso);
  const validDate = /^\d{2}\/\d{2}\/\d{4}$/.test(obuDate);

  const handleSubmitHours = (e: Event) => {
    e.preventDefault();
    if (!formMeta) return;
    if (!validDate) {
      setFormError('Pick a valid date.');
      return;
    }
    if (!validHours) {
      setFormError('Enter hours between 0.01 and 25.00.');
      return;
    }
    setFormError('');
    // Submit real HTML POST form straight to OBU's WS_StuHours.php
    nativeFormRef.current?.submit();
  };

  const totalAwardHours = data.hoursPaid + data.availableHoursToEarn;
  const loggedHours = data.hoursPaid + data.unpaidHours;
  const awardPct = totalAwardHours > 0 ? Math.min(100, Math.round((loggedHours / totalAwardHours) * 100)) : 0;
  const pendingDollars = data.hourlyRate !== null ? data.unpaidHours * data.hourlyRate : null;

  const filteredEntries = useMemo(() => {
    return data.entries.filter((e) => {
      if (statusFilter === 'unpaid') return !e.dateProcessed;
      if (statusFilter === 'paid') return Boolean(e.dateProcessed);
      return true;
    });
  }, [data.entries, statusFilter]);

  const byPayPeriod = useMemo(() => {
    const groups = new Map<string, { label: string; isPaid: boolean; hours: number; count: number; dates: string[] }>();
    for (const e of data.entries) {
      const key = e.dateProcessed ? `paid:${e.dateProcessed}` : 'unpaid';
      const existing = groups.get(key) || {
        label: e.dateProcessed ? `Processed ${e.dateProcessed}` : 'Unpaid (pending)',
        isPaid: Boolean(e.dateProcessed),
        hours: 0,
        count: 0,
        dates: [],
      };
      existing.hours = Math.round((existing.hours + e.hours) * 100) / 100;
      existing.count += 1;
      existing.dates.push(e.date);
      groups.set(key, existing);
    }
    return Array.from(groups.values());
  }, [data.entries]);

  const subtitleParts = [
    data.supervisor ? `Supervisor: ${data.supervisor}` : '',
    data.department || '',
    data.hourlyRate !== null ? `${fmtMoney(data.hourlyRate)}/hr` : '',
  ].filter(Boolean);

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Work study hours</h1>
          {subtitleParts.length > 0 && <p class="bi-page-sub">{subtitleParts.join(' · ')}</p>}
        </div>
        <div class="bi-actions-row">
          <button
            type="button"
            class="bi-btn bi-btn-primary"
            onClick={() => (formOpen ? setFormOpen(false) : openAddForm())}
          >
            {formOpen ? 'Close entry form' : 'Log hours'}
          </button>
          <button type="button" class="bi-btn" onClick={() => nav(data.summaryHref)}>
            Pay summary
          </button>
          <button type="button" class="bi-btn" onClick={() => window.print()}>
            Print
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      {/* 4-cell hairline metric strip */}
      <div class="bi-grid-4">
        <div class="bi-metric">
          <div class="bi-stat-label">Hours paid</div>
          <div class="bi-stat-value bi-sensitive">{data.hoursPaid.toFixed(2)}</div>
          <div class="bi-stat-meta bi-sensitive">
            {fmtMoney(data.amountPaid)} paid
            {data.hourlyRate !== null ? ` at ${fmtMoney(data.hourlyRate)}/hr` : ''}
          </div>
        </div>

        <div class="bi-metric">
          <div class="bi-stat-label">Unpaid hours</div>
          <div class="bi-stat-value bi-sensitive">{data.unpaidHours.toFixed(2)}</div>
          <div class="bi-stat-meta bi-sensitive">
            {pendingDollars !== null ? `Est. ${fmtMoney(pendingDollars)} pending` : 'Pending payroll'}
          </div>
        </div>

        <div class="bi-metric">
          <div class="bi-stat-label">Hours left to work</div>
          <div class="bi-stat-value bi-sensitive">{data.hoursLeftToWork.toFixed(2)}</div>
          <div class="bi-stat-meta bi-sensitive">
            {fmtMoney(data.availableAmountToEarn)} available to earn
          </div>
        </div>

        <div class="bi-metric">
          <div class="bi-stat-label">Award progress</div>
          <div class="bi-stat-value bi-sensitive">{awardPct}%</div>
          <div class="bi-progress-track" aria-hidden="true">
            <div class="bi-progress-fill" style={{ width: `${awardPct}%` }} />
          </div>
          <div class="bi-stat-meta bi-sensitive">
            {loggedHours.toFixed(2)} of {totalAwardHours.toFixed(2)} hrs logged
          </div>
        </div>
      </div>

      {/* Inline Real Work Study Entry Form */}
      {formOpen && (
        <section class="bi-card" style={{ marginBottom: '1.25rem' }}>
          <h2 class="bi-card-title">
            <span>{formMeta?.modeValue && formMeta.modeValue !== 'Add' ? `${formMeta.modeValue} time entry` : 'Log work study hours'}</span>
            <span class="bi-muted">Submits directly to OBU payroll</span>
          </h2>

          {loadingForm ? (
            <p class="bi-muted">Loading OBU time entry fields...</p>
          ) : (
            <>
              <div class="bi-ws-mode-row">
                <button
                  type="button"
                  class={`bi-chip${inputMode === 'decimal' ? ' is-active' : ''}`}
                  onClick={() => setInputMode('decimal')}
                >
                  Decimal hours
                </button>
                <button
                  type="button"
                  class={`bi-chip${inputMode === 'clock' ? ' is-active' : ''}`}
                  onClick={() => setInputMode('clock')}
                >
                  Start and end time
                </button>
              </div>

              <form
                ref={nativeFormRef}
                action={formMeta?.action || 'WS_StuHours.php'}
                method="post"
                onSubmit={handleSubmitHours}
                class="bi-ws-form-grid"
              >
                {formMeta?.hiddenInputs.map((h) => (
                  <input key={h.name} type="hidden" name={h.name} value={h.value} />
                ))}
                {/* OBU expects MM/DD/YYYY in SPDATE and mode=Add/Change */}
                <input type="hidden" name="SPDATE" value={obuDate} />
                <input type="hidden" name="mode" value={formMeta?.modeValue || 'Add'} />

                <label class="bi-ws-field">
                  <span>Date</span>
                  <input
                    class="bi-input"
                    type="date"
                    value={dateIso}
                    onInput={(e) => setDateIso((e.target as HTMLInputElement).value)}
                    required
                  />
                </label>

                {inputMode === 'clock' && (
                  <>
                    <label class="bi-ws-field">
                      <span>Start time</span>
                      <input
                        class="bi-input"
                        type="time"
                        value={startTime}
                        onInput={(e) => setStartTime((e.target as HTMLInputElement).value)}
                      />
                    </label>
                    <label class="bi-ws-field">
                      <span>End time</span>
                      <input
                        class="bi-input"
                        type="time"
                        value={endTime}
                        onInput={(e) => setEndTime((e.target as HTMLInputElement).value)}
                      />
                    </label>
                  </>
                )}

                <label class="bi-ws-field">
                  <span>Hours (decimal)</span>
                  <input
                    class="bi-input"
                    type="number"
                    name="SPHRS"
                    step="0.01"
                    min="0.01"
                    max="25"
                    placeholder="e.g. 2.50"
                    value={hoursStr}
                    onInput={(e) => {
                      setInputMode('decimal');
                      setHoursStr((e.target as HTMLInputElement).value);
                    }}
                    required
                  />
                </label>

                <div class="bi-ws-submit-col">
                  <button
                    type="submit"
                    class="bi-btn bi-btn-primary"
                    disabled={!formMeta || !validDate || !validHours}
                  >
                    {formMeta?.modeValue && formMeta.modeValue !== 'Add' ? formMeta.modeValue : 'Add hours'}
                  </button>
                  <button type="button" class="bi-btn" onClick={() => setFormOpen(false)}>
                    Cancel
                  </button>
                </div>
              </form>

              <div class="bi-small bi-muted" style={{ marginTop: '0.5rem' }}>
                {validHours && data.hourlyRate !== null
                  ? `${parsedHours.toFixed(2)} hrs on ${obuDate} = est. ${fmtMoney(parsedHours * data.hourlyRate)}`
                  : 'Enter a shift up to 25.00 hours. Dates submit in MM/DD/YYYY format.'}
              </div>
              {formError && (
                <div class="bi-small bi-bad" style={{ marginTop: '0.5rem' }}>
                  {formError}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Entries & Pay Period Tabs */}
      <section class="bi-card">
        <div class="bi-ws-bar">
          <div class="bi-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'entries'}
              class={`bi-tab${tab === 'entries' ? ' is-active' : ''}`}
              onClick={() => setTab('entries')}
            >
              Time log ({data.entries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'periods'}
              class={`bi-tab${tab === 'periods' ? ' is-active' : ''}`}
              onClick={() => setTab('periods')}
            >
              By pay period ({byPayPeriod.length})
            </button>
          </div>

          {tab === 'entries' && (
            <div class="bi-actions-row">
              {(['all', 'unpaid', 'paid'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  class={`bi-chip${statusFilter === f ? ' is-active' : ''}`}
                  onClick={() => setStatusFilter(f)}
                >
                  {f === 'all' ? 'All' : f === 'unpaid' ? 'Unpaid' : 'Paid'}
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === 'entries' ? (
          filteredEntries.length === 0 ? (
            <p class="bi-muted" style={{ margin: '1rem 0 0' }}>
              No time entries match this filter.
            </p>
          ) : (
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th class="num">Hours</th>
                    {data.hourlyRate !== null && <th class="num">Est. pay</th>}
                    <th>Student sign-off</th>
                    <th>Supervisor sign-off</th>
                    <th>Processed</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map((e, idx) => {
                    const st = entryStatus(e);
                    return (
                      <tr key={`${e.date}-${e.hours}-${idx}`}>
                        <td class="bi-strong bi-nowrap">{e.date}</td>
                        <td class="num bi-mono">{e.hours.toFixed(2)}</td>
                        {data.hourlyRate !== null && (
                          <td class="num bi-sensitive bi-muted">{fmtMoney(e.hours * data.hourlyRate)}</td>
                        )}
                        <td class="bi-nowrap">{e.studentSignoff || <span class="bi-muted">Pending</span>}</td>
                        <td class="bi-nowrap">{e.supervisorSignoff || <span class="bi-muted">Pending</span>}</td>
                        <td class="bi-nowrap">{e.dateProcessed || <span class="bi-muted">Unpaid</span>}</td>
                        <td class={`bi-nowrap ${st.tone}`}>{st.label}</td>
                        <td class="bi-nowrap">
                          {e.actions.length > 0 ? (
                            <div class="bi-actions-row">
                              {e.actions.map((act) => (
                                <a key={act.href + act.label} href={act.href}>
                                  {act.label}
                                </a>
                              ))}
                            </div>
                          ) : (
                            <span class="bi-muted bi-small">{e.locked ? 'Locked' : 'None'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div class="bi-table-wrap">
            <table class="bi-table">
              <thead>
                <tr>
                  <th>Pay period</th>
                  <th class="num">Shifts</th>
                  <th class="num">Total hours</th>
                  {data.hourlyRate !== null && <th class="num">Est. amount</th>}
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {byPayPeriod.map((p) => (
                  <tr key={p.label}>
                    <td class="bi-strong">{p.label}</td>
                    <td class="num">{p.count}</td>
                    <td class="num bi-mono">{p.hours.toFixed(2)}</td>
                    {data.hourlyRate !== null && (
                      <td class="num bi-sensitive">{fmtMoney(p.hours * data.hourlyRate)}</td>
                    )}
                    <td class={p.isPaid ? 'bi-ok' : 'bi-warn'}>{p.isPaid ? 'Paid' : 'Pending'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(data.prevPageHref || data.nextPageHref) && (
          <div class="bi-actions-row" style={{ marginTop: '0.875rem', justifyContent: 'flex-end' }}>
            {data.prevPageHref && (
              <a class="bi-btn bi-btn-sm" href={data.prevPageHref}>
                Previous 30
              </a>
            )}
            {data.nextPageHref && (
              <a class="bi-btn bi-btn-sm" href={data.nextPageHref}>
                Next 30
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function WorkStudySummaryView({ data }: { data: WorkStudySummaryData }) {
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const totalHours = data.rows.reduce((sum, r) => sum + r.hours, 0);

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Work study pay summary</h1>
          <p class="bi-page-sub">
            {[data.supervisor ? `Supervisor: ${data.supervisor}` : '', data.department].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn bi-btn-primary" onClick={() => nav(data.backHref)}>
            Back to hours
          </button>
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
          <div class="bi-stat-label">Hours paid</div>
          <div class="bi-stat-value bi-sensitive">{data.hoursPaid.toFixed(2)}</div>
          <div class="bi-stat-meta bi-sensitive">{fmtMoney(data.amountPaid)} paid</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Unpaid hours</div>
          <div class="bi-stat-value bi-sensitive">{data.unpaidHours.toFixed(2)}</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Hours left to work</div>
          <div class="bi-stat-value bi-sensitive">{data.hoursLeftToWork.toFixed(2)}</div>
        </div>
        <div class="bi-metric">
          <div class="bi-stat-label">Available to earn</div>
          <div class="bi-stat-value bi-sensitive">{fmtMoney(data.availableAmountToEarn)}</div>
        </div>
      </div>

      <section class="bi-card">
        <h2 class="bi-card-title">
          <span>Payroll summary</span>
          <span class="bi-muted">{data.rows.length} periods</span>
        </h2>
        <div class="bi-table-wrap">
          <table class="bi-table">
            <thead>
              <tr>
                <th>Date paid</th>
                <th class="num">Hours</th>
                {data.hourlyRate !== null && <th class="num">Est. amount</th>}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, i) => (
                <tr key={`${r.label}-${i}`}>
                  <td class={/unpaid/i.test(r.label) ? 'bi-warn bi-strong' : 'bi-strong'}>{r.label}</td>
                  <td class="num bi-mono">{r.hours.toFixed(2)}</td>
                  {data.hourlyRate !== null && (
                    <td class="num bi-sensitive">{fmtMoney(r.hours * data.hourlyRate)}</td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total logged</td>
                <td class="num bi-mono">{totalHours.toFixed(2)}</td>
                {data.hourlyRate !== null && (
                  <td class="num bi-sensitive">{fmtMoney(totalHours * data.hourlyRate)}</td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
