import { useState } from 'preact/hooks';
import { lookupTimeSlotExam, OBU_EXAM_SCHEDULE_URL } from '../lib/exams';
import { downloadTextFile, generateScheduleIcs } from '../lib/ics';
import type { SemesterSchedule } from '../lib/parsers/types';
import { swatchClass } from '../lib/palette';
import { TimetableGrid } from './TimetableGrid';

export function ScheduleView({ schedules }: { schedules: SemesterSchedule[] }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [showRaw, setShowRaw] = useState(false);

  const active = schedules[selectedIdx] || schedules[0];
  if (!active) {
    return (
      <div class="bi-root">
        <p class="bi-empty">No classes on this page.</p>
      </div>
    );
  }

  const handleExportIcs = () => {
    const ics = generateScheduleIcs(active);
    const slug = active.semester.toLowerCase().replace(/\s+/g, '-');
    downloadTextFile(`obu-schedule-${slug}.ics`, ics, 'text/calendar;charset=utf-8');
  };

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const blocks = active.courses.map((c, idx) => ({
    id: `${c.seq}-${c.code}`,
    code: c.code,
    title: c.title,
    room: c.room,
    instructor: c.instructor,
    dayCodes: c.dayCodes,
    startMin: c.startMin,
    endMin: c.endMin,
    swatchIndex: idx,
  }));

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Class schedule</h1>
          <p class="bi-page-sub">
            {active.semester}, {active.totalHours.toFixed(1)} hours
            {active.dateRange ? `, ${active.dateRange}` : ''}
          </p>
        </div>

        <div class="bi-actions-row">
          {schedules.length > 1 && (
            <select
              class="bi-input"
              aria-label="Semester"
              value={String(selectedIdx)}
              onChange={(e) => setSelectedIdx(Number((e.target as HTMLSelectElement).value))}
            >
              {schedules.map((s, i) => (
                <option key={s.semester} value={String(i)}>
                  {s.semester}
                </option>
              ))}
            </select>
          )}
          <button type="button" class="bi-btn bi-btn-primary" onClick={handleExportIcs}>
            Download .ics
          </button>
          <button type="button" class="bi-btn" onClick={() => window.print()}>
            Print
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU table' : 'Show OBU table'}
          </button>
        </div>
      </div>

      <section class="bi-card">
        <div class="bi-table-wrap">
          <table class="bi-table bi-sched-table">
            <thead>
              <tr>
                <th class="sw">
                  <span class="bi-sr">Color</span>
                </th>
                <th>Course</th>
                <th>Days and time</th>
                <th>Room</th>
                <th>Instructor</th>
                <th>Final exam</th>
                <th class="num">Seq</th>
              </tr>
            </thead>
            <tbody>
              {active.courses.map((c, idx) => {
                const exam = lookupTimeSlotExam(c.timeSlot);
                return (
                  <tr key={c.seq + c.code}>
                    <td class="sw">
                      <span class={`bi-swatch ${swatchClass(idx)}`} />
                    </td>
                    <td>
                      <div class="bi-strong">{c.code}</div>
                      <div class="bi-cell-sub">{c.title}</div>
                    </td>
                    <td class="bi-nowrap">
                      {c.days} {c.time}
                    </td>
                    <td>{c.room}</td>
                    <td>{c.instructor}</td>
                    <td>
                      {c.timeSlot ? (
                        <>
                          <div>Slot {c.timeSlot}</div>
                          {exam && <div class="bi-cell-sub">{exam.typicalExamWindow}</div>}
                        </>
                      ) : (
                        <span class="bi-muted">None listed</span>
                      )}
                    </td>
                    <td class="num bi-muted">{c.seq}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div class="bi-sched-cal">
          <TimetableGrid items={blocks} showChapel />
        </div>

        <p class="bi-muted bi-small bi-sched-foot">
          Exam slots follow OBU's published matrix.{' '}
          <a href={OBU_EXAM_SCHEDULE_URL} target="_blank" rel="noopener noreferrer">
            Check the exam schedule
          </a>
        </p>
      </section>
    </div>
  );
}
