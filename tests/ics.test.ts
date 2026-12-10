import { describe, expect, it } from 'vitest';
import { coursesConflict, generateScheduleIcs, parseDaysString, parseTimeRange } from '../src/lib/ics';
import type { SemesterSchedule } from '../src/lib/parsers/types';

describe('Schedule Time, Conflict, and ICS Export', () => {
  it('parses OBU day codes including TH -> R', () => {
    expect(parseDaysString('MWF')).toEqual(['M', 'W', 'F']);
    expect(parseDaysString('TTH')).toEqual(['T', 'R']);
    expect(parseDaysString('TH')).toEqual(['R']);
    expect(parseDaysString('TBA')).toEqual([]);
  });

  it('parses OBU 12-hour times without AM/PM', () => {
    expect(parseTimeRange('08:30-09:45')).toEqual({ startMin: 8 * 60 + 30, endMin: 9 * 60 + 45 });
    expect(parseTimeRange('11:00-12:15')).toEqual({ startMin: 11 * 60, endMin: 12 * 60 + 15 });
    expect(parseTimeRange('02:00-03:15')).toEqual({ startMin: 14 * 60, endMin: 15 * 60 + 15 });
    expect(parseTimeRange('0:00 - 0:00')).toEqual({ startMin: null, endMin: null });
  });

  it('detects overlapping course times accurately', () => {
    const a = { dayCodes: ['M', 'W', 'F'] as const, startMin: 600, endMin: 650 };
    const b = { dayCodes: ['M', 'W', 'F'] as const, startMin: 640, endMin: 690 };
    const c = { dayCodes: ['T', 'R'] as const, startMin: 600, endMin: 675 };
    expect(coursesConflict({ ...a, dayCodes: [...a.dayCodes] }, { ...b, dayCodes: [...b.dayCodes] })).toBe(true);
    expect(coursesConflict({ ...a, dayCodes: [...a.dayCodes] }, { ...c, dayCodes: [...c.dayCodes] })).toBe(false);
  });

  it('generates valid RFC 5545 VCALENDAR output', () => {
    const sched: SemesterSchedule = {
      semester: 'Fall 2026',
      termLabel: 'Fall Semester',
      dateRange: '08/25/2026 - 12/17/2026',
      startDate: '2026-08-25',
      endDate: '2026-12-17',
      totalHours: 3,
      courses: [
        {
          seq: '974',
          dept: 'CSCI',
          course: '3103',
          code: 'CSCI 3103',
          title: 'VIDEO GAME DEVT',
          timeSlot: 'K',
          days: 'TTH',
          time: '02:00-03:15',
          room: 'JSC342',
          instructor: 'Matocha, Jeff',
          startMin: 840,
          endMin: 915,
          dayCodes: ['T', 'R'],
          credits: 3,
        },
      ],
    };
    const ics = generateScheduleIcs(sched);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:CSCI 3103 - VIDEO GAME DEVT');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261217T235959');
    expect(ics).toContain('LOCATION:JSC342');
    expect(ics).toContain('END:VCALENDAR');
  });
});
