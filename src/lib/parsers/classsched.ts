import { inferCreditsFromCourseNumber, parseDaysString, parseTimeRange } from '../ics';
import type { ClassSchedOffering, ClassSchedPage } from './types';

function clean(s: string | null | undefined): string {
  return (s || '').replace(/\u00a0/g, ' ').trim().replace(/\s+/g, ' ');
}

function normalizeCourseNumber(raw: string): string {
  return clean(raw).replace(/\.0$/, '');
}

export function parseClassSchedPage(doc: Document): ClassSchedPage {
  const semSelect = doc.querySelector<HTMLSelectElement>('select[name="SEM_filt"]');
  const semesters = semSelect
    ? Array.from(semSelect.options).map((o) => ({
        value: o.value,
        label: clean(o.textContent),
        selected: o.selected || o.hasAttribute('selected'),
      }))
    : [];

  const activeSem = semesters.find((s) => s.selected) || semesters[0];
  const semesterLabel = activeSem?.label || 'Current Semester';
  const semesterCode = activeSem?.value || '';

  // Parse pagination ("Page 1 of 8")
  let currentPage = 1;
  let totalPages = 1;
  const pgInfo = doc.querySelector('.pg-info')?.textContent || '';
  const pgMatch = pgInfo.match(/Page\s+(\d+)\s+of\s+(\d+)/i);
  if (pgMatch) {
    currentPage = Number(pgMatch[1]);
    totalPages = Number(pgMatch[2]);
  }

  const csList = doc.querySelector('.cs-list');
  const offerings: ClassSchedOffering[] = [];

  if (csList) {
    let currentSchool = '';
    let currentDeptName = '';

    for (const child of Array.from(csList.children)) {
      if (child.classList.contains('cs-school')) {
        currentSchool = clean(child.querySelector('.cs-school-name')?.textContent || child.textContent);
        continue;
      }
      if (child.classList.contains('cs-dept')) {
        currentDeptName = clean(child.textContent);
        continue;
      }
      if (child.classList.contains('cs-note')) {
        const note = clean(child.textContent);
        if (note && offerings.length > 0) {
          offerings[offerings.length - 1].notes.push(note);
        }
        continue;
      }
      if (child.classList.contains('cs-row') && !child.classList.contains('cs-head')) {
        const cols = Array.from(child.children);
        // Columns: [0]=actions, [1]=seq, [2]=dept, [3]=course, [4]=title, [5]=max, [6]=enrolled(.cs-seats), [7]=pet, [8]=t-slot, [9]=term, [10]=days, [11]=time, [12]=room, [13]=instructor
        if (cols.length < 13) continue;

        const seq = clean(cols[1]?.textContent);
        const dept = clean(cols[2]?.textContent);
        const courseRaw = clean(cols[3]?.textContent);
        const title = clean(cols[4]?.textContent);
        const maxSeats = Number(clean(cols[5]?.textContent)) || 0;
        const enrolledText = clean(cols[6]?.querySelector('.cs-seat-count')?.textContent || cols[6]?.textContent);
        const enrolled = Number(enrolledText) || 0;
        const isFull = Boolean(cols[6]?.querySelector('.cs-full')) || (maxSeats > 0 && enrolled >= maxSeats);
        const openSeats = Math.max(0, maxSeats - enrolled);
        const petitions = Number(clean(cols[7]?.textContent)) || 0;
        const timeSlot = clean(cols[8]?.textContent);
        const term = clean(cols[9]?.textContent);
        const days = clean(cols[10]?.textContent);
        const time = clean(cols[11]?.textContent);
        const room = clean(cols[12]?.textContent);
        const instructor = clean(cols[13]?.textContent);

        if (!dept || !courseRaw) continue;
        const course = normalizeCourseNumber(courseRaw);
        const { startMin, endMin } = parseTimeRange(time);
        const dayCodes = parseDaysString(days);

        offerings.push({
          seq,
          dept,
          course,
          code: `${dept} ${course}`,
          title,
          maxSeats,
          enrolled,
          openSeats,
          isFull,
          petitions,
          timeSlot,
          term,
          days,
          dayCodes,
          time,
          startMin,
          endMin,
          room,
          instructor,
          school: currentSchool,
          departmentName: currentDeptName,
          notes: [],
          credits: inferCreditsFromCourseNumber(courseRaw),
        });
      }
    }
  }

  return {
    semesterLabel,
    semesterCode,
    semesters,
    currentPage,
    totalPages,
    offerings,
  };
}
