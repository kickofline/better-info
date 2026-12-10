import { useState } from 'preact/hooks';
import type { FinancialSummary, PreBillData } from '../lib/parsers/types';

interface FinanceViewProps {
  mode: 'fininfo' | 'regbill';
  fininfo?: FinancialSummary;
  prebill?: PreBillData;
}

const fmt = (n: number) =>
  '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function FinanceView({ mode, fininfo, prebill }: FinanceViewProps) {
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const rawToggle = (
    <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
      {showRaw ? 'Hide OBU page' : 'Show OBU page'}
    </button>
  );

  if (mode === 'regbill' && prebill) {
    const charges = prebill.lines.filter((l) => l.category === 'charge');
    const aid = prebill.lines.filter((l) => l.category === 'aid');
    const coverage =
      prebill.totalCharges > 0 ? Math.min(100, Math.round((prebill.totalAid / prebill.totalCharges) * 100)) : 0;

    const lineTable = (rows: typeof charges, total: number, credit: boolean) => (
      <div class="bi-table-wrap">
        <table class="bi-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Item</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => (
              <tr key={l.code + i}>
                <td class="bi-muted bi-mono">{l.code}</td>
                <td>{l.description}</td>
                <td class={`num bi-sensitive${credit ? ' bi-ok' : ''}`}>{fmt(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td>Total</td>
              <td class={`num bi-sensitive${credit ? ' bi-ok' : ''}`}>{fmt(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );

    return (
      <div class="bi-root">
        <div class="bi-page-head">
          <div>
            <h1 class="bi-page-title">Pre-bill</h1>
            <p class="bi-page-sub">{prebill.statementTitle}</p>
          </div>
          <div class="bi-actions-row">
            <button type="button" class="bi-btn" onClick={() => window.print()}>
              Print
            </button>
            {rawToggle}
          </div>
        </div>

        <div class="bi-grid-4">
          <div class="bi-metric">
            <div class="bi-stat-label">Charges</div>
            <div class="bi-stat-value bi-sensitive">{fmt(prebill.totalCharges)}</div>
          </div>
          <div class="bi-metric">
            <div class="bi-stat-label">Aid and scholarships</div>
            <div class="bi-stat-value bi-sensitive bi-ok">-{fmt(prebill.totalAid)}</div>
          </div>
          <div class="bi-metric">
            <div class="bi-stat-label">Balance due</div>
            <div class="bi-stat-value bi-sensitive">{fmt(prebill.balanceDue)}</div>
            <div class="bi-stat-meta">{prebill.dueLabel}</div>
          </div>
          <div class="bi-metric">
            <div class="bi-stat-label">Covered by aid</div>
            <div class="bi-stat-value bi-sensitive">{coverage}%</div>
            <div class="bi-progress-track" aria-hidden="true">
              <div class="bi-progress-fill" style={{ width: `${coverage}%` }} />
            </div>
          </div>
        </div>

        <div class="bi-grid-2 bi-grid-even">
          <section class="bi-card">
            <h2 class="bi-card-title">
              <span>Charges</span>
              <span class="bi-muted">{charges.length} items</span>
            </h2>
            {lineTable(charges, prebill.totalCharges, false)}
          </section>
          <section class="bi-card">
            <h2 class="bi-card-title">
              <span>Aid and scholarships</span>
              <span class="bi-muted">{aid.length} items</span>
            </h2>
            {lineTable(aid, prebill.totalAid, true)}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Account balance</h1>
          <p class="bi-page-sub">From Student Financial Services</p>
        </div>
        <div class="bi-actions-row">{rawToggle}</div>
      </div>

      {fininfo && (
        <>
          <div class="bi-grid-4 bi-grid-pair">
            <div class="bi-metric">
              <div class="bi-stat-label">Current balance</div>
              <div class="bi-stat-value bi-sensitive">{fmt(fininfo.currentBalance)}</div>
              <div class="bi-stat-meta">
                {fininfo.currentBalance <= 0 ? <span class="bi-ok">Nothing due</span> : 'Still owed'}
              </div>
            </div>
            <div class="bi-metric">
              <div class="bi-stat-label">Housing deposit</div>
              <div class="bi-stat-value bi-sensitive">{fmt(fininfo.housingDeposit)}</div>
              <div class="bi-stat-meta">On file</div>
            </div>
          </div>

          <section class="bi-card">
            <h2 class="bi-card-title">
              <span>Statements</span>
              <span class="bi-muted">{fininfo.statements.length} on file</span>
            </h2>
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th class="num">Previous</th>
                    <th class="num">Charges</th>
                    <th class="num">Credits</th>
                    <th class="num">New balance</th>
                    <th class="num">Payment due</th>
                  </tr>
                </thead>
                <tbody>
                  {fininfo.statements.map((s, i) => (
                    <tr key={s.date + i}>
                      <td class="bi-nowrap">{s.date}</td>
                      <td class="num bi-sensitive">${s.previousBalance}</td>
                      <td class="num bi-sensitive">${s.charges}</td>
                      <td class="num bi-sensitive">${s.credits}</td>
                      <td class="num bi-sensitive bi-strong">${s.newBalance}</td>
                      <td class="num bi-sensitive">${s.paymentDue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
