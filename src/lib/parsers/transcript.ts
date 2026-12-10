import { clean, directCells, directRows } from './dom';
import type { TranscriptCourse, TranscriptTerm } from './types';

function num(s: string | undefined): number {
  const n = Number(clean(s));
  return Number.isFinite(n) ? n : 0;
}

export function parseTranscript(doc: Document): TranscriptTerm[] {
  const tables = Array.from(doc.querySelectorAll<HTMLTableElement>('#contents table'));
  const mainTable = tables.find(
    (t) =>
      directRows(t).length > 5 &&
      /Fall|Spring|Summer|Winter/i.test(t.textContent || '') &&
      /Cumulative/i.test(t.textContent || '')
  );
  if (!mainTable) return [];

  const terms: TranscriptTerm[] = [];
  let current: TranscriptTerm | null = null;

  const topRows = directRows(mainTable);
  for (const row of topRows) {
    const nestedTable = row.querySelector<HTMLTableElement>('table');
    if (nestedTable && current) {
      for (const sRow of directRows(nestedTable)) {
        const sc = directCells(sRow).map((c) => clean(c.textContent));
        const label = sc[0]?.toLowerCase() || '';
        if (label === 'semester') {
          current.semesterHoursAttempted = num(sc[1]);
          current.semesterHoursEarned = num(sc[2]);
          current.semesterGpa = num(sc[4]);
        } else if (label === 'obu') {
          current.obuHoursAttempted = num(sc[1]);
          current.obuHoursEarned = num(sc[2]);
          current.obuQualityPoints = num(sc[3]);
          current.obuGpa = num(sc[4]);
        } else if (label === 'cumulative') {
          current.cumHoursAttempted = num(sc[1]);
          current.cumHoursEarned = num(sc[2]);
          current.cumQualityPoints = num(sc[3]);
          current.cumGpa = num(sc[4]);
          const chapelCell = sc.find((c) => /Chapel:/i.test(c));
          if (chapelCell) {
            const cm = chapelCell.match(/Chapel:\s*(\d+)/i);
            if (cm) current.chapelCredits = Number(cm[1]);
          }
        }
      }
      continue;
    }

    const cells = directCells(row).map((c) => clean(c.textContent));
    if (cells.length === 2 && /^(Fall|Spring|Summer|Winter)\s+\d{4}/i.test(cells[0])) {
      current = {
        semester: cells[0],
        institution: cells[1],
        termNote: '',
        courses: [],
        semesterHoursAttempted: 0,
        semesterHoursEarned: 0,
        semesterGpa: 0,
        obuHoursAttempted: 0,
        obuHoursEarned: 0,
        obuQualityPoints: 0,
        obuGpa: 0,
        cumHoursAttempted: 0,
        cumHoursEarned: 0,
        cumQualityPoints: 0,
        cumGpa: 0,
        chapelCredits: 0,
      };
      terms.push(current);
      continue;
    }

    if (cells.length === 2 && current && !current.termNote && /Semester|Term|Full/i.test(cells[0])) {
      current.termNote = `${cells[0]} ${cells[1]}`.trim();
      continue;
    }

    // Course row: 8-9 cells [flag, dept, course, title, attempted, earned, grade, qpts, ...]
    if (cells.length >= 8 && current && /^[A-Z]{2,5}$/.test(cells[1])) {
      const courseNum = cells[2].replace(/\.0$/, '');
      const course: TranscriptCourse = {
        flag: cells[0],
        dept: cells[1],
        course: courseNum,
        code: `${cells[1]} ${courseNum}`,
        title: cells[3],
        attempted: num(cells[4]),
        earned: num(cells[5]),
        grade: cells[6],
        qualityPoints: num(cells[7]),
      };
      current.courses.push(course);
    }
  }

  return terms;
}
