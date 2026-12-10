/**
 * Standard OBU time-slot reference (MWF / TTH lecture blocks).
 * Final exam days/times follow OBU's published semester exam matrix by Time Slot letter;
 * we surface the slot label + direct link to OBU's official exam schedule for confirmation.
 */
export interface TimeSlotExamInfo {
  slot: string;
  pattern: string;
  typicalExamWindow: string;
}

const SLOT_MAP: Record<string, TimeSlotExamInfo> = {
  A: { slot: 'A', pattern: 'MWF 8:00 AM', typicalExamWindow: 'Finals day 1, 8:00 AM' },
  B: { slot: 'B', pattern: 'TTH 8:30 AM', typicalExamWindow: 'Finals day 2, 8:00 AM' },
  C: { slot: 'C', pattern: 'MWF 9:00 AM', typicalExamWindow: 'Finals day 3, 8:00 AM' },
  D: { slot: 'D', pattern: 'T/TH 10:00 AM', typicalExamWindow: 'Chapel / Honors Block' },
  E: { slot: 'E', pattern: 'MWF 10:00 AM', typicalExamWindow: 'Finals day 1, 10:30 AM' },
  F: { slot: 'F', pattern: 'TTH 11:00 AM', typicalExamWindow: 'Finals day 2, 10:30 AM' },
  G: { slot: 'G', pattern: 'MWF 11:00 AM', typicalExamWindow: 'Finals day 3, 10:30 AM' },
  H: { slot: 'H', pattern: 'MWF 12:00 PM', typicalExamWindow: 'Finals day 4, 10:30 AM' },
  I: { slot: 'I', pattern: 'TTH 12:30 PM', typicalExamWindow: 'Finals day 4, 8:00 AM' },
  J: { slot: 'J', pattern: 'MWF 1:00 PM', typicalExamWindow: 'Finals day 1, 1:30 PM' },
  K: { slot: 'K', pattern: 'TTH 2:00 PM', typicalExamWindow: 'Finals day 2, 1:30 PM' },
  L: { slot: 'L', pattern: 'MWF 2:00 PM', typicalExamWindow: 'Finals day 3, 1:30 PM' },
  M: { slot: 'M', pattern: 'MWF 3:00 PM', typicalExamWindow: 'Finals day 4, 1:30 PM' },
  N: { slot: 'N', pattern: 'TTH 3:30 PM', typicalExamWindow: 'Finals day 1, 4:00 PM' },
};

export function lookupTimeSlotExam(slot: string): TimeSlotExamInfo | null {
  const key = slot.trim().toUpperCase();
  return SLOT_MAP[key] || null;
}

export const OBU_EXAM_SCHEDULE_URL = 'https://www.obu.edu/academics/semester-exam-schedule/';
