import type { DayCode, ScheduledCourse, SemesterSchedule } from './parsers/types';

const DAY_TO_ICS: Record<DayCode, string> = {
  M: 'MO',
  T: 'TU',
  W: 'WE',
  R: 'TH',
  F: 'FR',
};

const DAY_TO_JS_WEEKDAY: Record<DayCode, number> = {
  M: 1,
  T: 2,
  W: 3,
  R: 4,
  F: 5,
};

export function parseDaysString(raw: string): DayCode[] {
  const s = raw.trim().toUpperCase();
  if (!s || s === 'TBA' || s === 'ARR' || s === 'ONLINE') return [];
  const out: DayCode[] = [];
  let i = 0;
  while (i < s.length) {
    if (s.slice(i, i + 2) === 'TH') {
      out.push('R');
      i += 2;
      continue;
    }
    const ch = s[i];
    if (ch === 'M' || ch === 'T' || ch === 'W' || ch === 'R' || ch === 'F') {
      out.push(ch);
    }
    i++;
  }
  return [...new Set(out)];
}

/**
 * Parse OBU time range like "08:30-09:45", "10:00 - 10:50", "02:00-03:15".
 * OBU omits AM/PM on STUSCHED and CLASSSCHED: hours 07-11 are AM, 12 is PM, 01-06 are PM.
 */
export function parseTimeRange(raw: string): { startMin: number | null; endMin: number | null } {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!m) return { startMin: null, endMin: null };

  const sh = Number(m[1]);
  const sm = Number(m[2]);
  const eh = Number(m[3]);
  const em = Number(m[4]);
  if (sh === 0 && eh === 0) return { startMin: null, endMin: null };

  const to24 = (h: number) => {
    if (h >= 1 && h <= 6) return h + 12;
    return h;
  };

  let start = to24(sh) * 60 + sm;
  let end = to24(eh) * 60 + em;
  if (end < start && eh < 12) {
    end = (eh + 12) * 60 + em;
  }
  return { startMin: start, endMin: end };
}

export function formatMinutes(mins: number): string {
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'p' : 'a';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')}${suffix}`;
}

export function coursesConflict(
  a: { dayCodes: DayCode[]; startMin: number | null; endMin: number | null },
  b: { dayCodes: DayCode[]; startMin: number | null; endMin: number | null }
): boolean {
  if (a.startMin === null || a.endMin === null || b.startMin === null || b.endMin === null) return false;
  if (!a.dayCodes.some((d) => b.dayCodes.includes(d))) return false;
  return a.startMin < b.endMin && b.startMin < a.endMin;
}

export function inferCreditsFromCourseNumber(courseNum: string): number {
  const m = courseNum.trim().match(/^(\d{3,4})(\.5)?$/);
  if (!m) {
    const m2 = courseNum.trim().match(/^(\d{3,4})\.0$/);
    if (!m2) return 0;
    const digits = m2[1];
    return Number(digits[digits.length - 1]) || 0;
  }
  if (m[2] === '.5') return 0.5;
  const digits = m[1];
  return Number(digits[digits.length - 1]) || 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function firstMatchingDate(startIso: string, dayCodes: DayCode[]): Date {
  const [y, m, d] = startIso.split('-').map(Number);
  const targetWeekdays = new Set(dayCodes.map((c) => DAY_TO_JS_WEEKDAY[c]));
  const dt = new Date(y, m - 1, d);
  for (let i = 0; i < 7; i++) {
    if (targetWeekdays.has(dt.getDay())) return dt;
    dt.setDate(dt.getDate() + 1);
  }
  return new Date(y, m - 1, d);
}

function formatIcsLocalDateTime(dt: Date, totalMins: number): string {
  const h = Math.floor(totalMins / 60);
  const min = totalMins % 60;
  return `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}T${pad2(h)}${pad2(min)}00`;
}

export function generateScheduleIcs(schedule: SemesterSchedule): string {
  const startIso = schedule.startDate || '2026-08-25';
  const endIso = schedule.endDate || '2026-12-17';
  const untilStr = endIso.replace(/-/g, '') + 'T235959';
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Better INFO//OBU Schedule Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(`OBU ${schedule.semester}`)}`,
    'X-WR-TIMEZONE:America/Chicago',
  ];

  for (const c of schedule.courses) {
    if (!c.dayCodes.length || c.startMin === null || c.endMin === null) continue;
    const firstDate = firstMatchingDate(startIso, c.dayCodes);
    const byDay = c.dayCodes.map((d) => DAY_TO_ICS[d]).join(',');
    const uid = `better-info-${schedule.semester.replace(/\s+/g, '')}-${c.seq || c.code.replace(/\s+/g, '')}@info.obu.edu`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=America/Chicago:${formatIcsLocalDateTime(firstDate, c.startMin)}`,
      `DTEND;TZID=America/Chicago:${formatIcsLocalDateTime(firstDate, c.endMin)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${byDay};UNTIL=${untilStr}`,
      `SUMMARY:${escapeIcs(`${c.code} - ${c.title}`)}`,
      ...(c.room ? [`LOCATION:${escapeIcs(c.room)}`] : []),
      `DESCRIPTION:${escapeIcs(
        [
          `Instructor: ${c.instructor || 'TBA'}`,
          c.timeSlot ? `Time Slot: ${c.timeSlot}` : '',
          c.seq ? `Seq#: ${c.seq}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      )}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getNextClassToday(courses: ScheduledCourse[], now = new Date()): {
  current: ScheduledCourse | null;
  next: ScheduledCourse | null;
} {
  const jsToDay: Record<number, DayCode | undefined> = { 1: 'M', 2: 'T', 3: 'W', 4: 'R', 5: 'F' };
  const today = jsToDay[now.getDay()];
  if (!today) return { current: null, next: null };

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todays = courses
    .filter((c) => c.dayCodes.includes(today) && c.startMin !== null && c.endMin !== null)
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0));

  const current = todays.find((c) => (c.startMin ?? 0) <= nowMin && nowMin < (c.endMin ?? 0)) || null;
  const next = todays.find((c) => (c.startMin ?? 0) > nowMin) || null;
  return { current, next };
}
