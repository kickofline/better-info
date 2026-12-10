import { formatMinutes } from '../lib/ics';
import { swatchClass } from '../lib/palette';
import type { DayCode } from '../lib/parsers/types';

export interface TimetableBlockItem {
  id: string;
  code: string;
  title: string;
  room: string;
  instructor: string;
  dayCodes: DayCode[];
  startMin: number | null;
  endMin: number | null;
  swatchIndex: number;
}

interface TimetableGridProps {
  items: TimetableBlockItem[];
  showChapel?: boolean;
  onRemove?: (id: string) => void;
}

const DAYS: Array<{ code: DayCode; label: string }> = [
  { code: 'M', label: 'Mon' },
  { code: 'T', label: 'Tue' },
  { code: 'W', label: 'Wed' },
  { code: 'R', label: 'Thu' },
  { code: 'F', label: 'Fri' },
];

// Same scale as drewdettmer.com/courses: a 50-minute class fits code, time and one title line.
const HOUR_PX = 50;
const CHAPEL = { day: 'T' as DayCode, start: 10 * 60, end: 10 * 60 + 50 };

interface CalEvent {
  item: TimetableBlockItem | null; // null = chapel
  start: number;
  end: number;
  col: number;
  cols: number;
  conflict: boolean;
}

/** Side-by-side columns for overlapping events, mirroring the planner's layout(). */
function layout(events: CalEvent[]) {
  events.sort((a, b) => a.start - b.start || a.end - b.end);
  let cluster: CalEvent[] = [];
  let clusterEnd = -1;
  const close = () => {
    const width = Math.max(-1, ...cluster.map((e) => e.col)) + 1;
    for (const e of cluster) e.cols = width;
  };
  for (const e of events) {
    if (cluster.length && e.start >= clusterEnd) {
      close();
      cluster = [];
      clusterEnd = -1;
    }
    const used = new Set(cluster.filter((c) => c.end > e.start).map((c) => c.col));
    e.col = 0;
    while (used.has(e.col)) e.col++;
    cluster.push(e);
    clusterEnd = Math.max(clusterEnd, e.end);
  }
  close();
}

export function TimetableGrid({ items, showChapel = true, onRemove }: TimetableGridProps) {
  const scheduled = items.filter((it) => it.dayCodes.length && it.startMin !== null && it.endMin !== null);
  const unscheduled = items.filter((it) => !scheduled.includes(it));
  const hasChapelCourse = items.some((it) => /^CHAP/i.test(it.code));

  const byDay = new Map<DayCode, CalEvent[]>(DAYS.map((d) => [d.code, []]));
  for (const it of scheduled) {
    for (const d of it.dayCodes) {
      byDay.get(d)?.push({ item: it, start: it.startMin!, end: it.endMin!, col: 0, cols: 1, conflict: false });
    }
  }
  if (showChapel && !hasChapelCourse) {
    byDay.get(CHAPEL.day)!.push({ item: null, start: CHAPEL.start, end: CHAPEL.end, col: 0, cols: 1, conflict: false });
  }
  for (const events of byDay.values()) {
    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const [a, b] = [events[i], events[j]];
        if (a.start < b.end && b.start < a.end) a.conflict = b.conflict = true;
      }
    }
    layout(events);
  }

  const all = [...byDay.values()].flat();
  const first = Math.min(8, ...all.map((e) => Math.floor(e.start / 60)));
  const last = Math.max(17, ...all.map((e) => Math.ceil(e.end / 60)));
  const height = (last - first) * HOUR_PX;
  const hourCount = last - first;

  return (
    <div class="bi-calendar">
      <div class="bi-cal-grid" style={{ '--days': String(DAYS.length) }}>
        <div>
          <div class="bi-cal-head" />
          <div class="bi-cal-body" style={{ height: `${height}px` }}>
            {Array.from({ length: hourCount }, (_, i) => (
              <div key={i} class="bi-cal-hour" style={{ top: `${i * HOUR_PX}px` }}>
                {formatMinutes((first + i) * 60)}
              </div>
            ))}
          </div>
        </div>

        {DAYS.map((d) => (
          <div key={d.code} class="bi-cal-day">
            <div class="bi-cal-head">{d.label}</div>
            <div class="bi-cal-body" style={{ height: `${height}px` }}>
              {Array.from({ length: hourCount }, (_, i) => (
                <div key={i} class="bi-cal-line" style={{ top: `${i * HOUR_PX}px` }} />
              ))}
              {byDay.get(d.code)!.map((e, idx) => {
                const top = ((e.start - first * 60) / 60) * HOUR_PX;
                const size = Math.max(((e.end - e.start) / 60) * HOUR_PX, e.item && e.cols === 1 ? 40 : 24);
                const titleLines = Math.max(1, Math.floor((size - 7 - 16.4) / 14.8));
                const width = 100 / e.cols;
                const pos = {
                  top: `${top}px`,
                  height: `${size}px`,
                  left: `calc(${e.col * width}% + 2px)`,
                  width: `calc(${width}% - 4px)`,
                };
                const flags = `${e.cols > 1 ? ' narrow' : ''}${e.conflict ? ' conflict' : ''}`;
                if (!e.item) {
                  return (
                    <div key={`chapel-${idx}`} class={`bi-ev chapel${flags}`} style={pos}>
                      <b>Chapel</b>
                    </div>
                  );
                }
                const it = e.item;
                const time = `${formatMinutes(e.start)}–${formatMinutes(e.end)}`;
                return (
                  <div
                    key={`${d.code}-${it.id}`}
                    class={`bi-ev ${swatchClass(it.swatchIndex)}${flags}`}
                    style={pos}
                    title={`${it.code} · ${it.title} · ${time}${it.room ? ` · ${it.room}` : ''}`}
                  >
                    <div class="bi-ev-top">
                      <b>{it.code}</b>
                      {e.cols === 1 && <span class="bi-ev-time">{time}</span>}
                      {onRemove && (
                        <button
                          type="button"
                          class="bi-ev-remove bi-no-print"
                          onClick={() => onRemove(it.id)}
                          title={`Remove ${it.code}`}
                          aria-label={`Remove ${it.code}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    {e.cols === 1 && (
                      <span class="bi-ev-title" style={{ '--lines': String(titleLines) }}>
                        {it.title}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {unscheduled.length > 0 && (
        <p class="bi-muted bi-small bi-cal-note">
          Not on the calendar (online, TBA, or no meeting time):{' '}
          {unscheduled.map((it, i) => (
            <span key={it.id}>
              {i > 0 && ', '}
              {it.code}
              {onRemove && (
                <button
                  type="button"
                  class="bi-btn-link bi-no-print"
                  onClick={() => onRemove(it.id)}
                  aria-label={`Remove ${it.code}`}
                >
                  {' '}remove
                </button>
              )}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
