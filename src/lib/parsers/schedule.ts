import { inferCreditsFromCourseNumber, parseDaysString, parseTimeRange } from '../ics';
import { clean, directCells, directRows } from './dom';
import type { ScheduledCourse, SemesterSchedule } from './types';

function normalizeCourseNumber(raw: string): string {
  return clean(raw).replace(/\.0$/, '');
}

function parseDateRange(raw: string): { startDate: string | null; endDate: string | null } {
  const m = raw.match(/(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return { startDate: null, endDate: null };
  return {
    startDate: `${m[3]}-${m[1]}-${m[2]}`,
    endDate: `${m[6]}-${m[4]}-${m[5]}`,
  };
}

export function parseStudentSchedule(doc: Document): SemesterSchedule[] {
  const tables = Array.from(doc.querySelectorAll<HTMLTableElement>('table#listtable'));
  const schedules: SemesterSchedule[] = [];

  for (const table of tables) {
    const rows = directRows(table);
    if (rows.length < 3) continue;

    const semester = clean(directCells(rows[0])[0]?.textContent);
    if (!semester) continue;

    let termLabel = '';
    let dateRange = '';
    let totalHours = 0;
    const courses: ScheduledCourse[] = [];

    for (let i = 1; i < rows.length; i++) {
      const cells = directCells(rows[i]).map((c) => clean(c.textContent));
      if (cells.length === 0) continue;

      const joined = cells.join(' ');
      if (joined.startsWith('Total Semester Hours:')) {
        const hm = joined.match(/Total Semester Hours:\s*([\d.]+)/);
        if (hm) totalHours = Number(hm[1]);
        continue;
      }

      // Skip header row
      if (cells.includes('Seq#') && cells.includes('Dept')) continue;

      // Term date row (e.g. ["Fall Semester", "08/25/2026 - 12/17/2026 for 16 weeks"])
      if (cells.length <= 3 && /\d{2}\/\d{2}\/\d{4}/.test(joined)) {
        termLabel = cells[0] || '';
        dateRange = cells[1] || joined;
        continue;
      }

      // Course row has 10 cells: ["", Seq#, Dept, Course#, Title, Time Slot, Days, Time, Room, Instructor]
      if (cells.length >= 9) {
        const offset = cells[0] === '' ? 1 : 0;
        const seq = cells[offset] || '';
        const dept = cells[offset + 1] || '';
        const courseRaw = cells[offset + 2] || '';
        const title = cells[offset + 3] || '';
        const timeSlot = cells[offset + 4] || '';
        const days = cells[offset + 5] || '';
        const time = cells[offset + 6] || '';
        const room = cells[offset + 7] || '';
        const instructor = cells[offset + 8] || '';

        if (!dept || !courseRaw) continue;

        const course = normalizeCourseNumber(courseRaw);
        const { startMin, endMin } = parseTimeRange(time);
        const dayCodes = parseDaysString(days);
        const credits = inferCreditsFromCourseNumber(courseRaw);

        courses.push({
          seq,
          dept,
          course,
          code: `${dept} ${course}`,
          title,
          timeSlot,
          days,
          time,
          room,
          instructor,
          startMin,
          endMin,
          dayCodes,
          credits,
        });
      }
    }

    const { startDate, endDate } = parseDateRange(dateRange);
    schedules.push({
      semester,
      termLabel,
      dateRange,
      startDate,
      endDate,
      totalHours,
      courses,
    });
  }

  return schedules;
}
