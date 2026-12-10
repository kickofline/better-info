import type { AcademicStatus, SubstitutionItem } from './types';

function clean(s: string | null | undefined): string {
  return (s || '').replace(/\u00a0/g, ' ').trim().replace(/\s+/g, ' ');
}

export function parseGeneralAcademic(doc: Document): AcademicStatus {
  const fullText = clean(doc.body?.textContent || '');
  const getCellAfter = (label: string): string => {
    const cells = Array.from(doc.querySelectorAll('td, th'));
    for (let i = 0; i < cells.length - 1; i++) {
      if (clean(cells[i].textContent).toLowerCase() === label.toLowerCase()) {
        return clean(cells[i + 1].textContent);
      }
    }
    return '';
  };

  const studentName = getCellAfter('Preferred Name:') || getCellAfter('Name:') || 'Student';
  const classification = getCellAfter('Class:');
  const firstDegree = getCellAfter('1st Degree:');
  const secondDegree = getCellAfter('2nd Degree:');

  let artsAttended = 0;
  let artsRequired = 12;
  const artsMatch = fullText.match(/attended\s+(\d+)\s+out\s+of\s+(\d+)\s+events/i);
  if (artsMatch) {
    artsAttended = Number(artsMatch[1]);
    artsRequired = Number(artsMatch[2]);
  }

  const artsBreakdown: AcademicStatus['artsBreakdown'] = [];
  const tables = Array.from(doc.querySelectorAll('table'));
  const artsTable = tables.find(
    (t) => /Academic Year/i.test(t.textContent || '') && /Music/i.test(t.textContent || '') && t.rows.length <= 15
  );
  if (artsTable) {
    for (const row of Array.from(artsTable.rows)) {
      const c = Array.from(row.cells).map((x) => clean(x.textContent));
      if (c.length >= 5 && /^\d{4}-\d{2}$/.test(c[0])) {
        artsBreakdown.push({ year: c[0], music: c[1], art: c[2], theater: c[3], survey: c[4] });
      }
    }
  }

  const honorsEvents: AcademicStatus['honorsEvents'] = [];
  const honorsTable = tables.find((t) => t.id === 'displaytable' && /Honors Events/i.test(t.textContent || ''));
  if (honorsTable) {
    const rows = Array.from(honorsTable.rows).map((r) => clean(r.textContent));
    let curSem = '';
    for (const text of rows) {
      if (/^(Fall|Spring|Summer)\s+\d{4}$/i.test(text)) {
        curSem = text;
      } else if (/events?\s+attended/i.test(text) && curSem) {
        honorsEvents.push({ semester: curSem, summary: text });
      }
    }
  }

  return {
    studentName,
    classification,
    firstDegree,
    secondDegree,
    artsAttended,
    artsRequired,
    artsBreakdown,
    honorsEvents,
  };
}

export function parseSubSheet(doc: Document): SubstitutionItem[] {
  const table = doc.querySelector<HTMLTableElement>('table#listtable, table.mainlist');
  if (!table) return [];

  const items: SubstitutionItem[] = [];
  let category = 'GENERAL';
  for (let i = 1; i < table.rows.length; i++) {
    const cells = Array.from(table.rows[i].cells).map((c) => clean(c.textContent));
    if (cells.length < 4) continue;
    if (!cells[0] && !cells[1] && cells[2]) {
      category = cells[2];
      continue;
    }
    const dept = cells[0];
    const course = cells[1].replace(/\.0$/, '');
    const title = cells[2];
    const substitutionInfo = cells[3];
    if (!dept && !title) continue;
    items.push({
      category,
      dept,
      course,
      code: dept && course ? `${dept} ${course}` : title,
      title,
      substitutionInfo,
    });
  }
  return items;
}
