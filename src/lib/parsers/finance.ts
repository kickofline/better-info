import { clean, directCells, directRows } from './dom';
import type { FinancialSummary, PreBillData, PreBillLine } from './types';

function parseMoney(s: string): number {
  const cleaned = clean(s).replace(/[$,]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function parseFinancialInfo(doc: Document): FinancialSummary {
  let currentBalance = 0;
  let housingDeposit = 0;

  const displayTable = doc.querySelector<HTMLTableElement>('table#displaytable');
  if (displayTable) {
    for (const row of Array.from(displayTable.rows)) {
      const c = Array.from(row.cells).map((x) => clean(x.textContent));
      if (c.length < 2) continue;
      if (/Current Account Balance/i.test(c[0])) currentBalance = parseMoney(c[1]);
      if (/Housing Deposit Paid/i.test(c[0])) housingDeposit = parseMoney(c[1]);
    }
  }

  const statements: FinancialSummary['statements'] = [];
  const tables = Array.from(doc.querySelectorAll('table'));
  const stmtTable = tables.find((t) => /Statement History/i.test(t.textContent || ''));
  if (stmtTable) {
    for (const row of Array.from(stmtTable.rows)) {
      const c = Array.from(row.cells).map((x) => clean(x.textContent));
      const dateIdx = c.findIndex((val) => /^\d{2}\/\d{2}\/\d{4}$/.test(val));
      if (dateIdx >= 0) {
        const nums = c.slice(dateIdx + 1).filter((v) => /^-?[\d,]+\.\d{2}$/.test(v));
        statements.push({
          date: c[dateIdx],
          previousBalance: nums[0] || '0.00',
          charges: nums[1] || '0.00',
          credits: nums[2] || '0.00',
          newBalance: nums[3] || '0.00',
          paymentDue: nums[4] || nums[3] || '0.00',
        });
      }
    }
  }

  return { currentBalance, housingDeposit, statements };
}

export function parsePreBill(doc: Document): PreBillData {
  const fullText = clean(doc.body?.textContent || '');
  const stmtMatch = fullText.match(/Statement for\s+[^<]+?Registration/i);
  const statementTitle = stmtMatch ? clean(stmtMatch[0]) : 'Registration Pre-Bill';

  const lines: PreBillLine[] = [];
  let totalCharges = 0;
  let totalAid = 0;
  let balanceDue = 0;
  let dueLabel = 'Balance Due';
  let mode: 'charge' | 'aid' = 'charge';

  const tables = Array.from(doc.querySelectorAll<HTMLTableElement>('table'));
  // Pick the innermost table containing "Total anticipated charges" (since REGBILL wraps everything in a border table)
  const matchingTables = tables.filter((t) => /Total anticipated charges/i.test(t.textContent || ''));
  const lineTable = matchingTables[matchingTables.length - 1];
  if (lineTable) {
    for (const row of directRows(lineTable)) {
      const c = directCells(row).map((x) => clean(x.textContent));
      const joined = c.join(' ');

      if (/Total anticipated charges/i.test(joined)) {
        const last = c.slice().reverse().find((x) => /[\d,]+\.\d{2}/.test(x));
        if (last) totalCharges = parseMoney(last);
        mode = 'aid';
        continue;
      }
      if (/Total anticipated financial aid/i.test(joined)) {
        const last = c.slice().reverse().find((x) => /[\d,]+\.\d{2}/.test(x));
        if (last) totalAid = parseMoney(last);
        continue;
      }
      if (/Balance Due/i.test(joined)) {
        dueLabel = c[0] || 'Balance Due';
        const last = c.slice().reverse().find((x) => /[\d,]+\.\d{2}/.test(x));
        if (last) balanceDue = parseMoney(last);
        continue;
      }

      // Account code line e.g. "300-0000" | "TUITION - Spring Semester" | ... | "18,300.00"
      if (c.length >= 4 && /^\d{3}-\d{4}$/.test(c[0])) {
        const amtStr = c.slice(2).find((x) => /^-?[\d,]+\.\d{2}$/.test(x)) || '0.00';
        lines.push({
          code: c[0],
          description: c[1],
          amount: parseMoney(amtStr),
          category: mode,
        });
      }
    }
  }

  return {
    statementTitle,
    dueLabel,
    balanceDue,
    totalCharges,
    totalAid,
    lines,
  };
}
