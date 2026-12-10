import { inferCreditsFromCourseNumber } from '../ics';
import type { GradeRow, GradesData, TranscriptTerm } from './types';

function clean(s: string | null | undefined): string {
  return (s || '').replace(/\u00a0/g, ' ').trim().replace(/\s+/g, ' ');
}

export const GRADE_POINTS: Record<string, number | null> = {
  A: 4.0,
  B: 3.0,
  C: 2.0,
  D: 1.0,
  F: 0.0,
  S: null,
  P: null,
  CR: null,
  W: null,
  I: null,
  '': null,
};

export function parseGrades(doc: Document): GradesData {
  const noticeEl = Array.from(doc.querySelectorAll('h3')).find((h) =>
    /Final Grades|Mid-Term/i.test(h.textContent || '')
  );
  const notice = clean(noticeEl?.textContent);

  const table = doc.querySelector<HTMLTableElement>('table#listtable');
  let semester = '';
  const rows: GradeRow[] = [];

  if (table) {
    const trs = Array.from(table.rows);
    for (const tr of trs) {
      const cells = Array.from(tr.cells).map((c) => clean(c.textContent));
      if (cells.length === 1 && /^(Fall|Spring|Summer|Winter)\s+\d{4}/i.test(cells[0])) {
        semester = cells[0];
        continue;
      }
      if (cells.includes('Seq') && cells.includes('Dept')) continue;
      if (cells.length >= 7) {
        const seq = cells[0];
        const dept = cells[1];
        const courseRaw = cells[2];
        const title = cells[3];
        const midTermGrade = cells[4];
        const finalGrade = cells[5];
        const instructor = cells[6];
        if (!dept || !courseRaw) continue;
        const course = courseRaw.replace(/\.0$/, '');
        rows.push({
          seq,
          dept,
          course,
          code: `${dept} ${course}`,
          title,
          midTermGrade,
          finalGrade,
          instructor,
          inferredHours: inferCreditsFromCourseNumber(courseRaw),
        });
      }
    }
  }

  return { notice, semester, rows };
}

export interface WhatIfProjection {
  semesterHours: number;
  semesterGpa: number;
  projectedObuGpa: number;
  projectedCumGpa: number;
}

export function computeWhatIfGpa(
  rows: GradeRow[],
  simulatedGrades: Record<string, string>,
  latestTerm: TranscriptTerm | null
): WhatIfProjection {
  let semHrs = 0;
  let semPts = 0;
  for (const r of rows) {
    const g = (simulatedGrades[r.code] ?? r.finalGrade ?? '').trim().toUpperCase();
    const pts = GRADE_POINTS[g];
    if (pts === null || pts === undefined || r.inferredHours <= 0) continue;
    semHrs += r.inferredHours;
    semPts += pts * r.inferredHours;
  }

  const semesterGpa = semHrs > 0 ? semPts / semHrs : 0;
  const baseObuHrs = latestTerm?.obuHoursAttempted ?? 0;
  const baseObuPts = latestTerm?.obuQualityPoints ?? 0;
  const baseCumHrs = latestTerm?.cumHoursAttempted ?? 0;
  const baseCumPts = latestTerm?.cumQualityPoints ?? 0;

  const projectedObuGpa = baseObuHrs + semHrs > 0 ? (baseObuPts + semPts) / (baseObuHrs + semHrs) : semesterGpa;
  const projectedCumGpa = baseCumHrs + semHrs > 0 ? (baseCumPts + semPts) / (baseCumHrs + semHrs) : semesterGpa;

  return {
    semesterHours: semHrs,
    semesterGpa,
    projectedObuGpa,
    projectedCumGpa,
  };
}
