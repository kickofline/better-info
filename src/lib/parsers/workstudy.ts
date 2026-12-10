import { clean, directCells, directRows } from './dom';
import type {
  WorkStudyEntry,
  WorkStudyEntryAction,
  WorkStudyFormMeta,
  WorkStudyHoursData,
  WorkStudySummaryData,
} from './types';

function parseNum(raw: string): number {
  const n = Number(clean(raw).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function parseHeaderAndStats(doc: Document) {
  const h2 = doc.querySelector('#contents h2');
  const h2Text = clean((h2?.innerHTML || h2?.textContent || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '));

  let studentId = '';
  let studentName = '';
  let supervisor = '';
  let department = '';

  const idMatch = h2Text.match(/ID#\s*(\d+)/i);
  if (idMatch) studentId = idMatch[1];

  const mainMatch = h2Text.match(/(?:ID#\s*\d+\s*)?(.+?)\s+Workstudy\s+Time\s+for\s+(.+?)\s+in\s+(.+)$/i);
  if (mainMatch) {
    studentName = clean(mainMatch[1]);
    supervisor = clean(mainMatch[2]);
    department = clean(mainMatch[3]);
  }

  let hoursPaid = 0;
  let amountPaid = 0;
  let unpaidHours = 0;
  let availableHoursToEarn = 0;
  let availableAmountToEarn = 0;
  let hoursLeftToWork = 0;

  const statTables = Array.from(doc.querySelectorAll<HTMLTableElement>('#contents table'));
  const statMatches = statTables.filter(
    (t) => /Hours Paid:/i.test(t.textContent || '') && directRows(t).length >= 2 && directRows(t).length <= 5
  );
  const statTable = statMatches[statMatches.length - 1];
  if (statTable) {
    for (const row of directRows(statTable)) {
      const cells = directCells(row).map((c) => clean(c.textContent));
      for (let i = 0; i < cells.length - 1; i += 2) {
        const label = cells[i].toLowerCase();
        const val = parseNum(cells[i + 1]);
        if (label.includes('hours paid')) hoursPaid = val;
        else if (label.includes('amount paid')) amountPaid = val;
        else if (label.includes('unpaid hours')) unpaidHours = val;
        else if (label.includes('available hours')) availableHoursToEarn = val;
        else if (label.includes('available amount')) availableAmountToEarn = val;
        else if (label.includes('hours left')) hoursLeftToWork = val;
      }
    }
  }

  let hourlyRate: number | null = null;
  if (hoursPaid > 0 && amountPaid > 0) {
    hourlyRate = Math.round((amountPaid / hoursPaid) * 100) / 100;
  } else if (availableHoursToEarn > 0 && availableAmountToEarn > 0) {
    hourlyRate = Math.round((availableAmountToEarn / availableHoursToEarn) * 100) / 100;
  }

  return {
    studentId,
    studentName,
    supervisor,
    department,
    hoursPaid,
    amountPaid,
    unpaidHours,
    availableHoursToEarn,
    availableAmountToEarn,
    hoursLeftToWork,
    hourlyRate,
  };
}

export function parseWorkStudyChangeForm(doc: Document): WorkStudyFormMeta | null {
  const form = doc.querySelector<HTMLFormElement>('form#changeform');
  if (!form) return null;

  const hiddenInputs = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="hidden"]'))
    .filter((i) => i.name)
    .map((i) => ({ name: i.name, value: i.value }));

  const dateInput = form.querySelector<HTMLInputElement>('input[name="SPDATE"], #SPDATE');
  const hoursInput = form.querySelector<HTMLInputElement>('input[name="SPHRS"], #SPHRS');
  const submitInput = form.querySelector<HTMLInputElement>('input[type="submit"][name="mode"], #submitbutton');

  return {
    action: form.getAttribute('action') || 'WS_StuHours.php',
    modeValue: submitInput?.value || 'Add',
    dateValue: dateInput?.value || '',
    hoursValue: hoursInput?.value || '',
    hiddenInputs,
  };
}

export function parseWorkStudyHours(doc: Document): WorkStudyHoursData {
  const base = parseHeaderAndStats(doc);

  // Summary form xID
  const summaryForm = Array.from(doc.querySelectorAll<HTMLFormElement>('form')).find((f) =>
    /ws_stuhrssummary\.php/i.test(f.getAttribute('action') || '')
  );
  const xId = summaryForm?.querySelector<HTMLInputElement>('input[name="xID"]')?.value || base.studentId;
  const summaryHref = xId ? `/info/p3/ws_stuhrssummary.php?xID=${encodeURIComponent(xId)}` : '/info/p3/ws_stuhrssummary.php';

  const prevEl = doc.querySelector<HTMLAnchorElement>('#prevlinktop:not(.nondisp)');
  const nextEl = doc.querySelector<HTMLAnchorElement>('#nextlinktop:not(.nondisp)');

  const activeForm = parseWorkStudyChangeForm(doc);

  const entries: WorkStudyEntry[] = [];
  const table = doc.querySelector<HTMLTableElement>('table#listtable');
  if (table) {
    for (const row of directRows(table)) {
      const cells = directCells(row);
      if (cells.length < 6) continue;
      // Skip header row and inline changeform row
      if (cells[0].tagName.toUpperCase() === 'TH') continue;
      if (row.querySelector('form#changeform')) continue;

      const actionCell = cells[0];
      const date = clean(cells[1].textContent);
      const hours = parseNum(cells[2].textContent || '');
      const studentSignoff = clean(cells[3].textContent);
      const supervisorSignoff = clean(cells[4].textContent);
      const dateProcessed = clean(cells[5].textContent);

      if (!date) continue;

      const links = Array.from(actionCell.querySelectorAll<HTMLAnchorElement>('a[href]'));
      const actions: WorkStudyEntryAction[] = links
        .map((a) => {
          const img = a.querySelector('img');
          const label = clean(a.title || img?.title || img?.alt || a.textContent || 'Action');
          return { label, href: a.getAttribute('href') || '' };
        })
        .filter((a) => Boolean(a.href));

      const locked =
        actions.length === 0 &&
        (/Locked/i.test(actionCell.innerHTML) || Boolean(studentSignoff && supervisorSignoff));

      entries.push({
        date,
        hours,
        studentSignoff,
        supervisorSignoff,
        dateProcessed,
        locked,
        actions,
      });
    }
  }

  return {
    ...base,
    summaryHref,
    prevPageHref: prevEl?.getAttribute('href') || null,
    nextPageHref: nextEl?.getAttribute('href') || null,
    activeForm,
    entries,
  };
}

export function parseWorkStudySummary(doc: Document): WorkStudySummaryData {
  const base = parseHeaderAndStats(doc);
  const rows: Array<{ label: string; hours: number }> = [];
  const table = doc.querySelector<HTMLTableElement>('table#listtable');
  if (table) {
    for (const row of directRows(table)) {
      const cells = directCells(row);
      if (cells.length < 2 || cells[0].tagName.toUpperCase() === 'TH') continue;
      const label = clean(cells[0].textContent);
      const hours = parseNum(cells[1].textContent || '');
      if (label) rows.push({ label, hours });
    }
  }

  return {
    studentName: base.studentName,
    supervisor: base.supervisor,
    department: base.department,
    hoursPaid: base.hoursPaid,
    amountPaid: base.amountPaid,
    unpaidHours: base.unpaidHours,
    availableHoursToEarn: base.availableHoursToEarn,
    availableAmountToEarn: base.availableAmountToEarn,
    hoursLeftToWork: base.hoursLeftToWork,
    hourlyRate: base.hourlyRate,
    backHref: '/info/p3/WS_STUHOURS.php?P3PROG=WS_STUHOURS',
    rows,
  };
}

/** Convert HTML `<input type="date">` YYYY-MM-DD to OBU's MM/DD/YYYY. */
export function isoToObuDate(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso.trim();
  return `${m[2]}/${m[3]}/${m[1]}`;
}

/** Convert OBU's MM/DD/YYYY to HTML `<input type="date">` YYYY-MM-DD. */
export function obuToIsoDate(obu: string): string {
  const m = obu.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return '';
  return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/** Calculate decimal hours between two HH:MM 24h strings (rounded to 0.01). */
export function calcHoursBetween(startHm: string, endHm: string): number | null {
  const sm = startHm.match(/^(\d{1,2}):(\d{2})$/);
  const em = endHm.match(/^(\d{1,2}):(\d{2})$/);
  if (!sm || !em) return null;
  const s = Number(sm[1]) * 60 + Number(sm[2]);
  const e = Number(em[1]) * 60 + Number(em[2]);
  if (e <= s) return null;
  return Math.round(((e - s) / 60) * 100) / 100;
}
