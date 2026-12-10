import { useEffect, useMemo, useState } from 'preact/hooks';
import { coursesConflict } from '../lib/ics';
import { parseClassSchedPage, parseDegreePlanDetail, parseDegreePlanList, parseStudentSchedule } from '../lib/parsers';
import type { ClassSchedOffering, ScheduledCourse } from '../lib/parsers/types';
import { parseHtmlDocument, safeFetchHtml } from '../lib/safety';
import { swatchClass } from '../lib/palette';
import { TimetableGrid } from './TimetableGrid';

export function ClassSchedEnhancer({ sourceDoc }: { sourceDoc: Document }) {
  const initialPage = useMemo(() => parseClassSchedPage(sourceDoc), [sourceDoc]);
  const [allOfferings, setAllOfferings] = useState<ClassSchedOffering[]>(initialPage.offerings);
  const [pagesLoaded, setPagesLoaded] = useState(1);
  const [loadingPages, setLoadingPages] = useState(false);

  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [fitsSchedule, setFitsSchedule] = useState(false);
  const [neededOnly, setNeededOnly] = useState(false);
  const [noFriday, setNoFriday] = useState(false);

  const [enrolledCourses, setEnrolledCourses] = useState<ScheduledCourse[]>([]);
  const [neededCodes, setNeededCodes] = useState<Set<string>>(new Set());
  const [previewList, setPreviewList] = useState<ClassSchedOffering[]>([]);
  const [showEnhancedList, setShowEnhancedList] = useState(false);

  useEffect(() => {
    const banner = sourceDoc.querySelector<HTMLElement>(
      'body > div[style*="#2d104f"], body > div[style*="rgb(45, 16, 79)"]'
    );
    if (banner && banner.textContent?.trim().toLowerCase() === 'class schedule') {
      banner.textContent = 'Course listing';
    }
  }, [sourceDoc]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [schedHtml, dpListHtml] = await Promise.allSettled([
          safeFetchHtml('/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED'),
          safeFetchHtml('/info/p3/DPLIST.php?P3PROG=STU_DPLIST'),
        ]);
        if (!alive) return;
        if (schedHtml.status === 'fulfilled') {
          const scheds = parseStudentSchedule(parseHtmlDocument(schedHtml.value));
          const match =
            scheds.find((s) => s.semester.toLowerCase() === initialPage.semesterLabel.toLowerCase()) || scheds[0];
          if (match) setEnrolledCourses(match.courses);
        }
        if (dpListHtml.status === 'fulfilled') {
          const plans = parseDegreePlanList(parseHtmlDocument(dpListHtml.value));
          const needed = new Set<string>();
          for (const p of plans.slice(0, 2)) {
            const html = await safeFetchHtml(p.href);
            const detail = parseDegreePlanDetail(parseHtmlDocument(html), p.smtrck);
            for (const c of detail.courses) {
              if (c.status === 'planned' || c.status === 'unplaced') needed.add(c.code);
            }
          }
          if (alive) setNeededCodes(needed);
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      alive = false;
    };
  }, [initialPage.semesterLabel]);

  const loadAllPages = async () => {
    if (loadingPages || initialPage.totalPages <= 1) return;
    setLoadingPages(true);
    try {
      const byPage = new Map<number, ClassSchedOffering[]>();
      byPage.set(initialPage.currentPage, initialPage.offerings);
      let loaded = 1;
      for (let p = 1; p <= Math.min(initialPage.totalPages, 12); p++) {
        if (p === initialPage.currentPage) continue;
        const html = await safeFetchHtml(`/info/p3/CLASSSCHED.php?fromfile=&page=${p}`);
        const parsed = parseClassSchedPage(parseHtmlDocument(html));
        byPage.set(p, parsed.offerings);
        loaded++;
        setPagesLoaded(loaded);
      }
      const merged: ClassSchedOffering[] = [];
      const seen = new Set<string>();
      for (let p = 1; p <= Math.min(initialPage.totalPages, 12); p++) {
        for (const o of byPage.get(p) || []) {
          const k = `${o.seq}-${o.code}`;
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(o);
          }
        }
      }
      setAllOfferings(merged);
      setShowEnhancedList(true);
    } finally {
      setLoadingPages(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allOfferings.filter((o) => {
      if (openOnly && o.isFull) return false;
      if (noFriday && o.dayCodes.includes('F')) return false;
      if (neededOnly && !neededCodes.has(o.code)) return false;
      if (fitsSchedule) {
        const busy = [...enrolledCourses, ...previewList];
        if (busy.some((b) => coursesConflict(o, b))) return false;
      }
      if (q) {
        const hay = `${o.code} ${o.title} ${o.instructor} ${o.room} ${o.seq} ${o.departmentName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allOfferings, query, openOnly, noFriday, neededOnly, fitsSchedule, enrolledCourses, previewList, neededCodes]);

  // Apply non-destructive row filtering directly to stock .cs-list when not using merged multi-page view
  useEffect(() => {
    const csList = sourceDoc.querySelector<HTMLElement>('.cs-list');
    if (!csList) return;
    csList.style.display = showEnhancedList ? 'none' : '';

    if (showEnhancedList) return;
    const matchSeqs = new Set(filtered.map((f) => `${f.seq}|${f.code}`));
    const hasFilters = Boolean(query.trim() || openOnly || fitsSchedule || neededOnly || noFriday);
    for (const row of Array.from(csList.querySelectorAll<HTMLElement>('.cs-row:not(.cs-head)'))) {
      if (!hasFilters) {
        row.style.display = '';
        continue;
      }
      const cols = Array.from(row.children);
      const seq = (cols[1]?.textContent || '').trim();
      const dept = (cols[2]?.textContent || '').trim();
      const num = (cols[3]?.textContent || '').trim().replace(/\.0$/, '');
      row.style.display = matchSeqs.has(`${seq}|${dept} ${num}`) ? '' : 'none';
    }
  }, [sourceDoc, filtered, showEnhancedList, query, openOnly, fitsSchedule, neededOnly, noFriday]);

  const togglePreview = (o: ClassSchedOffering) => {
    setPreviewList((prev) =>
      prev.some((x) => x.seq === o.seq && x.code === o.code)
        ? prev.filter((x) => !(x.seq === o.seq && x.code === o.code))
        : [...prev, o]
    );
  };

  const chips: Array<{ on: boolean; set: (fn: (v: boolean) => boolean) => void; label: string; title?: string }> = [
    { on: openOnly, set: setOpenOnly, label: 'Open seats' },
    {
      on: fitsSchedule,
      set: setFitsSchedule,
      label: 'Fits my schedule',
      title: 'Hide sections that overlap your classes or the ones you are previewing',
    },
    {
      on: neededOnly,
      set: setNeededOnly,
      label: `On my degree plan, ${neededCodes.size}`,
      title: 'Only courses your degree plan lists as planned or unplaced',
    },
    { on: noFriday, set: setNoFriday, label: 'No Friday' },
  ];

  const previewIndex = (o: ClassSchedOffering) =>
    enrolledCourses.length + previewList.findIndex((x) => x.seq === o.seq && x.code === o.code);

  return (
    <div class="bi-root bi-cs-root">
      <div class="bi-cs-toolbar">
        <span class="bi-cs-label">Filter {initialPage.semesterLabel}</span>

        <input
          class="bi-input bi-grow"
          type="search"
          aria-label="Filter sections"
          placeholder="Code, title, instructor, or room"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />

        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            class={`bi-chip${c.on ? ' is-active' : ''}`}
            aria-pressed={c.on}
            title={c.title}
            onClick={() => c.set((v) => !v)}
          >
            {c.label}
          </button>
        ))}

        <span class="bi-cs-actions">
          {initialPage.totalPages > 1 && pagesLoaded < initialPage.totalPages && (
            <button type="button" class="bi-btn bi-btn-sm" disabled={loadingPages} onClick={loadAllPages}>
              {loadingPages
                ? `Loading page ${pagesLoaded} of ${initialPage.totalPages}`
                : `Load all ${initialPage.totalPages} pages`}
            </button>
          )}
          <button type="button" class="bi-btn bi-btn-sm bi-btn-quiet" onClick={() => setShowEnhancedList((v) => !v)}>
            {showEnhancedList ? 'Show OBU list' : `List view, ${filtered.length}`}
          </button>
        </span>
      </div>

      {previewList.length > 0 && (
        <section class="bi-card bi-cs-card">
          <h2 class="bi-card-title">
            <span>Week preview</span>
            <span class="bi-actions-row">
              <span class="bi-muted">
                {enrolledCourses.length} enrolled, {previewList.length} previewing
              </span>
              <button type="button" class="bi-btn bi-btn-sm bi-btn-quiet" onClick={() => setPreviewList([])}>
                Clear
              </button>
            </span>
          </h2>
          <TimetableGrid
            items={[
              ...enrolledCourses.map((c, idx) => ({
                id: `enr-${c.seq}-${c.code}`,
                code: c.code,
                title: c.title,
                room: c.room,
                instructor: c.instructor,
                dayCodes: c.dayCodes,
                startMin: c.startMin,
                endMin: c.endMin,
                swatchIndex: idx,
              })),
              ...previewList.map((o, idx) => ({
                id: `pre-${o.seq}-${o.code}`,
                code: o.code,
                title: o.title,
                room: o.room,
                instructor: o.instructor,
                dayCodes: o.dayCodes,
                startMin: o.startMin,
                endMin: o.endMin,
                swatchIndex: enrolledCourses.length + idx,
              })),
            ]}
            onRemove={(id) => {
              if (id.startsWith('pre-')) {
                setPreviewList((prev) => prev.filter((o) => `pre-${o.seq}-${o.code}` !== id));
              }
            }}
          />
        </section>
      )}

      {showEnhancedList && (
        <section class="bi-card bi-cs-card">
          <h2 class="bi-card-title">
            <span>Sections</span>
            <span class="bi-muted">
              {filtered.length} of {allOfferings.length} loaded
              {filtered.length > 150 ? ', showing the first 150' : ''}
            </span>
          </h2>
          <div class="bi-table-wrap">
            <table class="bi-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th class="num">Seats</th>
                  <th>Days and time</th>
                  <th>Room</th>
                  <th>Instructor</th>
                  <th>
                    <span class="bi-sr">Preview</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 150).map((o) => {
                  const inPreview = previewList.some((x) => x.seq === o.seq && x.code === o.code);
                  return (
                    <tr key={`${o.seq}-${o.code}`}>
                      <td>
                        <div>
                          {inPreview && <span class={`bi-swatch ${swatchClass(previewIndex(o))}`} />}{' '}
                          <span class="bi-strong">{o.code}</span> <span class="bi-muted bi-small">seq {o.seq}</span>
                        </div>
                        <div class="bi-cell-sub">{o.title}</div>
                        {neededCodes.has(o.code) && <div class="bi-state plan">On your degree plan</div>}
                        {o.notes.length > 0 && <div class="bi-small bi-warn">{o.notes.join('. ')}</div>}
                      </td>
                      <td class="num">
                        <div>
                          {o.enrolled} of {o.maxSeats}
                        </div>
                        <div class={`bi-state ${o.isFull ? 'bad' : 'ok'}`}>{o.isFull ? 'Full' : 'Open'}</div>
                      </td>
                      <td class="bi-nowrap">
                        {o.days} {o.time}
                      </td>
                      <td>{o.room}</td>
                      <td>{o.instructor}</td>
                      <td class="num">
                        <button
                          type="button"
                          class={`bi-btn bi-btn-sm${inPreview ? ' bi-btn-primary' : ''}`}
                          aria-pressed={inPreview}
                          onClick={() => togglePreview(o)}
                        >
                          {inPreview ? 'Previewing' : 'Preview'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
