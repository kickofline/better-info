import type { JSX } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  autoPopulatePlan,
  checkPlanPlacements,
  evaluatePrereqExpr,
  formatPrereqExpr,
  getEquivalentCodes,
  loadCatalog,
  lookupCatalogCourse,
  normalizeCatalogYear,
  type CatalogIndex,
  type CourseCheckIssue,
} from '../lib/catalog';
import {
  addCourseToUndeclaredPlan,
  deleteUndeclaredPlan,
  savePlannedSemestersToObu,
  updateCourseOnUndeclaredPlan,
} from '../lib/degreePlanApi';
import { coursesConflict } from '../lib/ics';
import { parseSubSheet } from '../lib/parsers/academic';
import { parseClassSchedPage } from '../lib/parsers/classsched';
import { compareTerms, parseDegreePlanDetail, parseDegreePlanList } from '../lib/parsers/degreePlan';
import { parseStudentSchedule } from '../lib/parsers/schedule';
import type {
  ClassSchedOffering,
  ClassSchedPage,
  DegreePlanDetail,
  DegreePlanSandboxState,
  DegreePlanSummary,
  SandboxCustomCourse,
} from '../lib/parsers/types';
import { parseHtmlDocument, safeFetchHtml } from '../lib/safety';
import { clearSandbox, loadSandbox, saveSandbox } from '../lib/storage';
import { swatchClass } from '../lib/palette';
import { TimetableGrid, type TimetableBlockItem } from './TimetableGrid';
import { CourseFinder, type FinderAddRequest } from './dpb/CourseFinder';
import { CourseInspector, type InspectorObuEdit } from './dpb/CourseInspector';
import { Layer } from './dpb/Dialog';
import { NewPlanDialog } from './dpb/NewPlanDialog';
import {
  COMBINED,
  FULL_TIME_HOURS,
  ISSUE_LABEL,
  OVERLOAD_HOURS,
  RESIDENCE_HOURS_GOAL,
  STATUS_LABEL,
  STATUS_RANK,
  STATUS_TONE,
  TOTAL_HOURS_GOAL,
  TRANSFER_COL,
  UPPER_HOURS_GOAL,
  buildPlanCourses,
  buildTermColumns,
  buildTermOptions,
  computeSectionStats,
  courseTitle,
  currentTermLabel,
  emptySandbox,
  fmtHrs,
  hasRealCode,
  hoursLabel,
  isRegularTerm,
  isTransferBucketCourse,
  meetingLabel,
  mergeCombined,
  milestone,
  normalizeSandbox,
  offeredHint,
  offeredLabel,
  offeringId,
  clashesChapel,
  pct,
  plural,
  prereqLeaves,
  sectionLabel,
  shortMajor,
  titleCase,
  type BuildCtx,
  type PlanBundle,
  type RoadmapCourse,
} from './dpb/model';

/* ------------------------------------------------------------------ */
/* Public contract                                                     */
/* ------------------------------------------------------------------ */

export interface DegreePlanBuilderProps {
  initialPlans?: DegreePlanSummary[];
  initialDetail?: DegreePlanDetail;
}

// Read-only routes. Writes only happen through degreePlanApi on an explicit click.
const DPLIST_URL = '/info/p3/DPLIST.php?P3PROG=STU_DPLIST';
const STUSCHED_URL = '/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED';
const SUBSHEET_URL = '/info/p3/SUBSHEET.php?P3PROG=SUBSHEET';
const CLASSSCHED_URL = '/info/p3/CLASSSCHED.php?P3PROG=STU_CLASSSCHED';
const classSchedPageUrl = (n: number) => `/info/p3/CLASSSCHED.php?fromfile=&page=${n}`;
const FINDER_PAGE_SIZE = 40;
const DRAG_TYPE = 'application/x-bi-course';
const COL_DRAG_TYPE = 'application/x-bi-term';

type TabKey = 'roadmap' | 'timetable' | 'sandbox';
type IssueMap = Map<string, CourseCheckIssue[]>;

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isDraftPlan(summary: DegreePlanSummary, detail: DegreePlanDetail | null): boolean {
  if (detail && typeof detail.isDeclared === 'boolean') return !detail.isDeclared;
  return !summary.declared;
}

function sortPlans(plans: DegreePlanSummary[]): DegreePlanSummary[] {
  const r = (p: DegreePlanSummary) => (p.declared ? (/primary/i.test(p.type) ? 0 : /secondary/i.test(p.type) ? 1 : 2) : 3);
  return [...plans].sort((a, b) => r(a) - r(b));
}

function labelBundles(list: PlanBundle[]): PlanBundle[] {
  let drafts = 0;
  const draftTotal = list.filter((b) => b.isDraft).length;
  return list.map((b, idx) => {
    if (b.isDraft) {
      drafts++;
      return { ...b, label: draftTotal > 1 ? `Draft ${drafts}` : 'Draft' };
    }
    return { ...b, label: b.summary.type || (idx === 0 ? 'Primary' : `Plan ${idx + 1}`) };
  });
}

function summaryFromDetail(detail: DegreePlanDetail, smtrck: string): DegreePlanSummary {
  return {
    smtrck,
    href: `/info/p3/DPLAN.php?SMTRCK=${encodeURIComponent(smtrck)}`,
    degree: detail.degree,
    type: 'Primary',
    seq: '',
    created: '',
    declared: detail.dateDeclared,
    major: detail.major,
    catalogYear: detail.catalogYear,
    plannedGraduation: detail.plannedGraduation,
    createdBy: '',
  };
}

/* ------------------------------------------------------------------ */
/* Catalog + live CLASSSCHED hooks                                     */
/* ------------------------------------------------------------------ */

function useCatalog(rawYear: string) {
  const year = normalizeCatalogYear(rawYear);
  const [state, setState] = useState<{ year: string; index: CatalogIndex | null; status: 'loading' | 'ready' | 'error' }>({
    year,
    index: null,
    status: 'loading',
  });
  useEffect(() => {
    let alive = true;
    setState((s) => (s.year === year && s.index ? s : { year, index: null, status: 'loading' }));
    loadCatalog(year).then(
      (index) => alive && setState({ year, index, status: 'ready' }),
      () => alive && setState({ year, index: null, status: 'error' })
    );
    return () => {
      alive = false;
    };
  }, [year]);
  return state;
}

interface ClassSchedState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string;
  page: ClassSchedPage | null;
  offerings: ClassSchedOffering[];
  pagesLoaded: number;
  loadingAll: boolean;
}

function useClassSched(enabled: boolean) {
  const [state, setState] = useState<ClassSchedState>({
    status: 'idle',
    error: '',
    page: null,
    offerings: [],
    pagesLoaded: 0,
    loadingAll: false,
  });
  const [attempt, setAttempt] = useState(0);
  const [started, setStarted] = useState(-1);

  useEffect(() => {
    if (!enabled || started === attempt) return;
    setStarted(attempt);
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    (async () => {
      try {
        const html = await safeFetchHtml(CLASSSCHED_URL);
        const page = parseClassSchedPage(parseHtmlDocument(html));
        setState((s) => ({ ...s, status: 'ready', page, offerings: page.offerings, pagesLoaded: 1 }));
      } catch (err) {
        setState((s) => ({ ...s, status: 'error', error: errText(err) }));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, attempt]);

  const loadAll = useCallback(async () => {
    const page = state.page;
    if (!page || state.loadingAll || state.pagesLoaded >= page.totalPages) return;
    setState((s) => ({ ...s, loadingAll: true }));
    const seen = new Set(state.offerings.map(offeringId));
    try {
      for (let p = state.pagesLoaded + 1; p <= page.totalPages; p++) {
        const html = await safeFetchHtml(classSchedPageUrl(p));
        const parsed = parseClassSchedPage(parseHtmlDocument(html));
        const fresh = parsed.offerings.filter((o) => {
          const id = offeringId(o);
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        setState((s) => ({ ...s, offerings: [...s.offerings, ...fresh], pagesLoaded: p }));
      }
    } catch (err) {
      setState((s) => ({ ...s, error: errText(err) }));
    } finally {
      setState((s) => ({ ...s, loadingAll: false }));
    }
  }, [state.page, state.loadingAll, state.pagesLoaded, state.offerings]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, loadAll, retry };
}

type ClassSchedHook = ReturnType<typeof useClassSched>;

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

type Flash = { tone: 'ok' | 'warn' | 'bad'; text: string; undo?: () => void } | null;

export function DegreePlanBuilder(props: DegreePlanBuilderProps): JSX.Element {
  const { initialPlans, initialDetail } = props;
  const [bundles, setBundles] = useState<PlanBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [inProgress, setInProgress] = useState<Map<string, string>>(new Map());
  const [subs, setSubs] = useState<Map<string, string>>(new Map());
  const [sandboxes, setSandboxes] = useState<Record<string, DegreePlanSandboxState>>({});
  const [view, setView] = useState<string>('');
  const [tab, setTab] = useState<TabKey>('roadmap');
  const [showStock, setShowStock] = useState(false);
  const [inspectKey, setInspectKey] = useState<string | null>(null);
  const [finderOpen, setFinderOpen] = useState(false);
  const [fillingSlot, setFillingSlot] = useState<RoadmapCourse | null>(null);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sectionsWanted, setSectionsWanted] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);

  const currentTerm = useMemo(() => currentTermLabel(), []);
  const inProgressCodes = useMemo(() => new Set(inProgress.keys()), [inProgress]);

  /* ---------- Initial read-only load ---------- */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [schedRes, subRes, listRes] = await Promise.allSettled([
          safeFetchHtml(STUSCHED_URL),
          safeFetchHtml(SUBSHEET_URL),
          initialPlans && initialPlans.length ? Promise.resolve('') : safeFetchHtml(DPLIST_URL),
        ]);
        if (!alive) return;

        const ip = new Map<string, string>();
        if (schedRes.status === 'fulfilled') {
          const today = new Date().toISOString().slice(0, 10);
          for (const s of parseStudentSchedule(parseHtmlDocument(schedRes.value))) {
            if (s.endDate && s.endDate < today) continue;
            for (const c of s.courses) if (!ip.has(c.code)) ip.set(c.code, s.semester);
          }
        }
        const subMap = new Map<string, string>();
        if (subRes.status === 'fulfilled') {
          for (const item of parseSubSheet(parseHtmlDocument(subRes.value))) {
            if (item.code && item.substitutionInfo) subMap.set(item.code, item.substitutionInfo);
          }
        }

        let plans: DegreePlanSummary[] = initialPlans && initialPlans.length ? initialPlans : [];
        if (!plans.length && listRes.status === 'fulfilled' && listRes.value) {
          plans = parseDegreePlanList(parseHtmlDocument(listRes.value));
        }
        if (!plans.length && initialDetail) plans = [summaryFromDetail(initialDetail, initialDetail.smtrck || 'current')];
        plans = sortPlans(plans);

        const loaded: PlanBundle[] = [];
        const sbx: Record<string, DegreePlanSandboxState> = {};
        for (let i = 0; i < plans.length; i++) {
          const summary = plans[i];
          const key = summary.smtrck || `plan-${i}`;
          let detail: DegreePlanDetail | null = null;
          let error: string | undefined;
          try {
            if (initialDetail && (initialDetail.smtrck === summary.smtrck || plans.length === 1)) detail = initialDetail;
            else detail = parseDegreePlanDetail(parseHtmlDocument(await safeFetchHtml(summary.href)), summary.smtrck, new Set(ip.keys()));
          } catch (err) {
            error = errText(err);
          }
          sbx[key] = normalizeSandbox(await loadSandbox(key));
          loaded.push({ key, summary, label: '', isDraft: isDraftPlan(summary, detail), detail, error });
        }
        if (!alive) return;

        const labeled = labelBundles(loaded);
        setInProgress(ip);
        setSubs(subMap);
        setBundles(labeled);
        setSandboxes(sbx);
        setView((initialDetail && labeled.find((b) => b.summary.smtrck === initialDetail.smtrck)?.key) || labeled[0]?.key || '');
        if (!labeled.length) setLoadError('No degree plans were found on DPLIST.');
      } catch (err) {
        if (alive) setLoadError(errText(err));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- Sandbox persistence ---------- */
  const updateSandbox = useCallback((planKey: string, fn: (s: DegreePlanSandboxState) => DegreePlanSandboxState) => {
    setSandboxes((prev) => {
      const next: DegreePlanSandboxState = { ...fn(prev[planKey] ?? emptySandbox()), updatedAt: Date.now() };
      void saveSandbox(planKey, next);
      return { ...prev, [planKey]: next };
    });
  }, []);

  const declaredBundles = useMemo(() => bundles.filter((b) => !b.isDraft), [bundles]);
  const combinedBundles = declaredBundles.length > 1 ? declaredBundles : [];
  const worksheetOwner = bundles[0]?.key ?? '';
  const ownerSandbox = sandboxes[worksheetOwner] ?? emptySandbox();

  const isCombined = view === COMBINED && combinedBundles.length > 1;
  const activeBundle = isCombined ? null : bundles.find((b) => b.key === view) ?? null;
  const headBundle = activeBundle ?? combinedBundles[0] ?? bundles[0] ?? null;
  const catalogYear = headBundle?.detail?.catalogYear || headBundle?.summary.catalogYear || '';
  const catalog = useCatalog(catalogYear);

  /* ---------- Derived roadmap model ---------- */
  const ctx: BuildCtx = useMemo(() => ({ inProgress, subs, catalog: catalog.index }), [inProgress, subs, catalog.index]);

  const perPlan = useMemo(() => {
    const m = new Map<string, RoadmapCourse[]>();
    for (const b of bundles) m.set(b.key, buildPlanCourses(b, sandboxes[b.key] ?? emptySandbox(), ctx));
    return m;
  }, [bundles, sandboxes, ctx]);

  const overlapCodes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of combinedBundles) {
      const list = perPlan.get(b.key) ?? [];
      const codes = new Set(list.filter((c) => c.status !== 'not_required' && hasRealCode(c.code)).map((c) => c.code));
      codes.forEach((code) => counts.set(code, (counts.get(code) ?? 0) + 1));
    }
    return new Set(Array.from(counts.entries()).filter(([, n]) => n >= 2).map(([c]) => c));
  }, [perPlan, combinedBundles]);

  const courses = useMemo(() => {
    if (isCombined) return mergeCombined(combinedBundles.map((b) => perPlan.get(b.key) ?? []));
    return perPlan.get(view) ?? [];
  }, [isCombined, combinedBundles, perPlan, view]);

  const issues: IssueMap = useMemo(() => {
    const out: IssueMap = new Map();
    if (!catalog.index) return out;
    const placements = courses
      .filter((c) => hasRealCode(c.code))
      .map((c) => ({ key: c.key, code: c.code, term: c.term, hours: c.hours, status: c.status }));
    const raw = checkPlanPlacements(catalog.index, placements);
    for (const c of courses) {
      const list = raw.get(c.key);
      if (list && list.length && c.isEditable) out.set(c.key, list);
    }
    return out;
  }, [courses, catalog.index]);

  const sectionOrder = useMemo(() => {
    const src = isCombined ? combinedBundles : activeBundle ? [activeBundle] : [];
    const out: string[] = [];
    for (const b of src) for (const s of b.detail?.sections ?? []) if (!out.includes(s)) out.push(s);
    return out;
  }, [isCombined, combinedBundles, activeBundle]);

  const gradTerm = useMemo(() => {
    const src = isCombined ? combinedBundles : activeBundle ? [activeBundle] : [];
    const terms = src.map((b) => b.detail?.plannedGraduation || b.summary.plannedGraduation).filter(Boolean);
    return terms.sort(compareTerms)[terms.length - 1] || '';
  }, [isCombined, combinedBundles, activeBundle]);

  const columns = useMemo(() => buildTermColumns(courses, gradTerm, currentTerm), [courses, gradTerm, currentTerm]);
  const termOptions = useMemo(() => buildTermOptions(columns, currentTerm), [columns, currentTerm]);

  /* ---------- Sandbox actions ---------- */
  const moveCourse = useCallback(
    (course: RoadmapCourse, term: string) => {
      for (const ref of course.refs) {
        updateSandbox(ref.planKey, (s) => {
          if (ref.custom) return { ...s, addedCourses: s.addedCourses.map((a) => (a.id === ref.id ? { ...a, term } : a)) };
          const moved = { ...s.movedTerms };
          if (term === ref.stockTerm) delete moved[ref.id];
          else moved[ref.id] = term;
          return { ...s, movedTerms: moved };
        });
      }
    },
    [updateSandbox]
  );

  const removeCustom = useCallback(
    (course: RoadmapCourse) => {
      for (const ref of course.refs) {
        if (!ref.custom) continue;
        updateSandbox(ref.planKey, (s) => {
          const nextFilled = { ...(s.filledSlots ?? {}) };
          for (const [slotId, customId] of Object.entries(nextFilled)) {
            if (customId === ref.id) delete nextFilled[slotId];
          }
          return {
            ...s,
            addedCourses: s.addedCourses.filter((a) => a.id !== ref.id),
            filledSlots: nextFilled,
          };
        });
      }
    },
    [updateSandbox]
  );

  const addCustom = useCallback(
    (course: Omit<SandboxCustomCourse, 'id'>, slotToFill?: RoadmapCourse | null) => {
      const slotRef = slotToFill?.refs.find((r) => !r.custom);
      const planKey = slotRef?.planKey ?? (isCombined ? worksheetOwner : view);
      if (!planKey) return;
      const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      updateSandbox(planKey, (s) => {
        const filledSlots = { ...(s.filledSlots ?? {}) };
        if (slotRef) filledSlots[slotRef.id] = id;
        return { ...s, addedCourses: [...s.addedCourses, { ...course, id }], filledSlots };
      });
    },
    [isCombined, worksheetOwner, view, updateSandbox]
  );

  const realUnplacedCount = useMemo(
    () => courses.filter((c) => c.isEditable && !c.term && hasRealCode(c.code)).length,
    [courses]
  );

  const autoPopulate = useCallback(() => {
    const startTerm =
      termOptions.find((t) => isRegularTerm(t) && compareTerms(t, currentTerm) > 0) ?? currentTerm;

    const placements = courses.map((c) => ({
      key: c.key,
      code: c.code,
      term: c.term,
      hours: c.hours,
      status: c.status,
    }));

    const result = autoPopulatePlan(catalog.index, placements, termOptions, {
      startTerm,
      targetHours: 16,
      maxHours: 17,
    });

    if (result.placedCount === 0) {
      setFlash({
        tone: 'warn',
        text:
          result.skippedPlaceholders > 0
            ? `Nothing left to place automatically (${plural(result.skippedPlaceholders, 'choose-a-course slot')} stay in Unplaced).`
            : 'No unplaced courses could be scheduled automatically.',
      });
      return;
    }

    const byKey = new Map(courses.map((c) => [c.key, c]));
    const perPlanMoves = new Map<string, Array<{ id: string; custom: boolean; stockTerm: string; term: string }>>();
    for (const [key, term] of result.assignments.entries()) {
      const course = byKey.get(key);
      if (!course || !course.isEditable) continue;
      for (const ref of course.refs) {
        const list = perPlanMoves.get(ref.planKey) ?? [];
        list.push({ id: ref.id, custom: ref.custom, stockTerm: ref.stockTerm, term });
        perPlanMoves.set(ref.planKey, list);
      }
    }

    // Snapshot previous sandbox state for 1-click Undo
    const prevSnapshot = new Map<string, DegreePlanSandboxState>();
    for (const planKey of perPlanMoves.keys()) {
      const cur = sandboxes[planKey] ?? emptySandbox();
      prevSnapshot.set(planKey, {
        ...cur,
        movedTerms: { ...cur.movedTerms },
        addedCourses: cur.addedCourses.map((a) => ({ ...a })),
      });
    }

    for (const [planKey, moves] of perPlanMoves.entries()) {
      updateSandbox(planKey, (s) => {
        const moved = { ...s.movedTerms };
        let added = s.addedCourses;
        for (const m of moves) {
          if (m.custom) {
            added = added.map((a) => (a.id === m.id ? { ...a, term: m.term } : a));
          } else if (m.term === m.stockTerm) {
            delete moved[m.id];
          } else {
            moved[m.id] = m.term;
          }
        }
        return { ...s, movedTerms: moved, addedCourses: added };
      });
    }

    const undo = () => {
      for (const [planKey, snap] of prevSnapshot.entries()) {
        updateSandbox(planKey, () => snap);
      }
      setFlash(null);
    };

    const span =
      result.usedTerms.length > 1
        ? `${result.usedTerms[0]} through ${result.usedTerms[result.usedTerms.length - 1]}`
        : result.usedTerms[0] ?? 'upcoming terms';
    const notes: string[] = [];
    if (result.skippedPlaceholders > 0) {
      notes.push(`${plural(result.skippedPlaceholders, 'placeholder slot')} left in Unplaced`);
    }
    if (result.remainingKeys.length > 0) {
      notes.push(`${plural(result.remainingKeys.length, 'course')} kept in Unplaced due to missing prerequisites or offerings`);
    }
    const suffix = notes.length ? ` (${notes.join('; ')}).` : '.';

    setFlash({
      tone: 'ok',
      text: `Auto-populated ${plural(result.placedCount, 'course')} across ${span}${suffix} Review changes and save to INFO when ready.`,
      undo,
    });
  }, [catalog.index, courses, currentTerm, sandboxes, termOptions, updateSandbox]);

  const swapTerms = useCallback(
    (fromTerm: string, toTerm: string) => {
      if (!fromTerm || !toTerm || fromTerm === toTerm) return;
      const fromCourses = courses.filter((c) => c.term === fromTerm && c.isEditable);
      const toCourses = courses.filter((c) => c.term === toTerm && c.isEditable);
      if (fromCourses.length === 0 && toCourses.length === 0) return;

      const perPlanMoves = new Map<string, Array<{ id: string; custom: boolean; stockTerm: string; term: string }>>();
      const enqueue = (list: RoadmapCourse[], nextTerm: string) => {
        for (const c of list) {
          for (const ref of c.refs) {
            const arr = perPlanMoves.get(ref.planKey) ?? [];
            arr.push({ id: ref.id, custom: ref.custom, stockTerm: ref.stockTerm, term: nextTerm });
            perPlanMoves.set(ref.planKey, arr);
          }
        }
      };
      enqueue(fromCourses, toTerm);
      enqueue(toCourses, fromTerm);

      const prevSnapshot = new Map<string, DegreePlanSandboxState>();
      for (const planKey of perPlanMoves.keys()) {
        const cur = sandboxes[planKey] ?? emptySandbox();
        prevSnapshot.set(planKey, {
          ...cur,
          movedTerms: { ...cur.movedTerms },
          addedCourses: cur.addedCourses.map((a) => ({ ...a })),
        });
      }

      for (const [planKey, moves] of perPlanMoves.entries()) {
        updateSandbox(planKey, (s) => {
          const moved = { ...s.movedTerms };
          let added = s.addedCourses;
          for (const m of moves) {
            if (m.custom) added = added.map((a) => (a.id === m.id ? { ...a, term: m.term } : a));
            else if (m.term === m.stockTerm) delete moved[m.id];
            else moved[m.id] = m.term;
          }
          return { ...s, movedTerms: moved, addedCourses: added };
        });
      }

      const undo = () => {
        for (const [planKey, snap] of prevSnapshot.entries()) updateSandbox(planKey, () => snap);
        setFlash(null);
      };

      setFlash({
        tone: 'ok',
        text:
          toCourses.length === 0
            ? `Moved ${plural(fromCourses.length, 'course')} from ${fromTerm} to ${toTerm}.`
            : `Swapped ${fromTerm} (${fromCourses.length}) and ${toTerm} (${toCourses.length}).`,
        undo,
      });
    },
    [courses, sandboxes, updateSandbox]
  );

  const toggleOffering = useCallback(
    (o: ClassSchedOffering, semesterLabel: string) => {
      if (!worksheetOwner) return;
      updateSandbox(worksheetOwner, (s) => {
        const id = offeringId(o);
        if (s.worksheetOfferings.some((w) => offeringId(w) === id)) {
          const next = s.worksheetOfferings.filter((w) => offeringId(w) !== id);
          return { ...s, worksheetTerm: next.length === 0 ? '' : s.worksheetTerm, worksheetOfferings: next };
        }
        if (
          semesterLabel &&
          s.worksheetTerm &&
          s.worksheetTerm.toLowerCase() !== semesterLabel.toLowerCase() &&
          s.worksheetOfferings.length > 0
        ) {
          const n = s.worksheetOfferings.length;
          const replace = window.confirm(
            `Your worksheet has ${plural(n, 'section')} from ${s.worksheetTerm}. Clear ${n === 1 ? 'it' : 'them'} and start a ${semesterLabel} worksheet?`
          );
          if (!replace) return s;
          return { ...s, worksheetTerm: semesterLabel, worksheetOfferings: [o] };
        }
        return { ...s, worksheetTerm: semesterLabel || s.worksheetTerm, worksheetOfferings: [...s.worksheetOfferings, o] };
      });
    },
    [worksheetOwner, updateSandbox]
  );

  const removeOfferingById = useCallback(
    (id: string) => {
      if (!worksheetOwner) return;
      updateSandbox(worksheetOwner, (s) => ({ ...s, worksheetOfferings: s.worksheetOfferings.filter((w) => offeringId(w) !== id) }));
    },
    [worksheetOwner, updateSandbox]
  );

  const resetSandboxes = useCallback(async () => {
    const keys = bundles.map((b) => b.key);
    if (!window.confirm("Clear your moved courses, added courses, and worksheet? Your degree plan in INFO won't change.")) return;
    for (const k of keys) await clearSandbox(k);
    setSandboxes(Object.fromEntries(keys.map((k) => [k, emptySandbox()])));
  }, [bundles]);

  const toggleStock = () => {
    const next = !showStock;
    setShowStock(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  /* ---------- INFO writes (explicit clicks only) ---------- */
  const refreshDetail = useCallback(
    async (bundle: PlanBundle, fromWrite: DegreePlanDetail | null): Promise<DegreePlanDetail> => {
      if (fromWrite && fromWrite.courses.length > 0) return fromWrite;
      const html = await safeFetchHtml(bundle.summary.href, { forceRefresh: true });
      return parseDegreePlanDetail(parseHtmlDocument(html), bundle.summary.smtrck, inProgressCodes);
    },
    [inProgressCodes]
  );

  const replaceDetail = useCallback((key: string, detail: DegreePlanDetail) => {
    setBundles((prev) => labelBundles(prev.map((b) => (b.key === key ? { ...b, detail, isDraft: isDraftPlan(b.summary, detail) } : b))));
  }, []);

  const activeMoves = useMemo(() => {
    if (!activeBundle?.detail) return [];
    return (perPlan.get(activeBundle.key) ?? []).filter((c) => c.isMoved && !c.isCustom);
  }, [activeBundle, perPlan]);
  const canSaveSemesters = Boolean(activeBundle?.detail?.editSemestersParams) && activeMoves.length > 0;

  const saveSemesters = async () => {
    const b = activeBundle;
    if (!b?.detail) return;
    const moved = sandboxes[b.key]?.movedTerms ?? {};
    const ids = new Set(b.detail.courses.map((c) => c.id));
    const overrides = Object.fromEntries(Object.entries(moved).filter(([id]) => ids.has(id)));
    const res = await savePlannedSemestersToObu(b.detail, overrides, inProgressCodes);
    const fresh = await refreshDetail(b, res.detail);
    const freshById = new Map(fresh.courses.map((c) => [c.id, c]));
    const savedIds = Object.entries(overrides)
      .filter(([id, term]) => (freshById.get(id)?.term ?? null) === term)
      .map(([id]) => id);
    const saved = savedIds.length;
    updateSandbox(b.key, (s) => {
      const next = { ...s.movedTerms };
      for (const id of savedIds) delete next[id];
      return { ...s, movedTerms: next };
    });
    replaceDetail(b.key, fresh);
    const left = Object.keys(overrides).length - saved;
    setFlash(
      left > 0
        ? {
            tone: 'warn',
            text: `Saved ${plural(saved, 'semester change')} to INFO. ${plural(left, 'change')} didn't stick${
              res.skippedCourses.length ? `: ${res.skippedCourses.join(', ')} isn't in INFO's semester list` : ''
            }.`,
          }
        : { tone: 'ok', text: `Saved ${plural(saved, 'semester change')} to INFO.` }
    );
  };

  const deleteDraft = async () => {
    const b = activeBundle;
    if (!b?.detail || b.detail.isDeclared || !b.detail.canDelete) return;
    await deleteUndeclaredPlan(b.detail);
    await clearSandbox(b.key);
    const remaining = labelBundles(bundles.filter((x) => x.key !== b.key));
    setBundles(remaining);
    setView(remaining[0]?.key ?? '');
    setFlash({ tone: 'ok', text: 'Deleted the draft plan from INFO.' });
  };

  const onPlanCreated = async (smtrck: string, detail: DegreePlanDetail) => {
    if (!smtrck) {
      throw new Error('INFO did not return a plan ID for the new draft. Reload Degree Plans to check.');
    }
    let summary: DegreePlanSummary | undefined;
    try {
      const html = await safeFetchHtml(DPLIST_URL, { forceRefresh: true });
      summary = parseDegreePlanList(parseHtmlDocument(html)).find((p) => p.smtrck === smtrck);
    } catch {
      // DPLIST refresh is optional; fall back to the wizard response.
    }
    const key = smtrck;
    const finalSummary = summary ?? summaryFromDetail(detail, key);
    const fresh = await refreshDetail({ key, summary: finalSummary, label: '', isDraft: true, detail: null }, detail);
    const bundle: PlanBundle = { key, summary: finalSummary, label: '', isDraft: isDraftPlan(finalSummary, fresh), detail: fresh };
    setSandboxes((prev) => ({ ...prev, [key]: emptySandbox() }));
    setBundles((prev) => labelBundles([...prev.filter((b) => b.key !== key), bundle]));
    setView(key);
    setTab('roadmap');
    setNewPlanOpen(false);
    setFlash({ tone: 'ok', text: 'Created a draft plan in INFO. It has not been sent to your advisor.' });
  };

  const canAddToObu = Boolean(activeBundle?.detail && !activeBundle.detail.isDeclared && activeBundle.detail.canEditCourses);

  const addToObu = async (req: FinderAddRequest) => {
    const b = activeBundle;
    if (!b?.detail) return;
    const next = await addCourseToUndeclaredPlan(
      b.detail,
      { section: req.course.section, dept: req.dept, courseNum: req.courseNum, termLabel: req.course.term, note: req.note },
      inProgressCodes
    );
    const slotRef = fillingSlot?.refs.find((r) => !r.custom && r.planKey === b.key);
    if (slotRef) {
      updateSandbox(b.key, (s) => ({
        ...s,
        filledSlots: { ...(s.filledSlots ?? {}), [slotRef.id]: 'obu' },
      }));
    }
    replaceDetail(b.key, await refreshDetail(b, next));
    setFinderOpen(false);
    setFillingSlot(null);
    setFlash({ tone: 'ok', text: `Added ${req.course.code} to your draft plan in INFO.` });
  };

  /* ---------- Live CLASSSCHED ---------- */
  const classSched = useClassSched(tab === 'timetable' || sectionsWanted);

  const neededCodes = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) if ((c.status === 'planned' || c.status === 'unplaced') && hasRealCode(c.code)) set.add(c.code);
    return set;
  }, [courses]);

  /* ---------- Inspector wiring ---------- */
  const inspected = inspectKey ? courses.find((c) => c.key === inspectKey) ?? null : null;
  const openInspector = useCallback(
    (key: string) => {
      const target = courses.find((c) => c.key === key);
      if (target?.isPlaceholder) {
        setFillingSlot(target);
        setFinderOpen(true);
        return;
      }
      setInspectKey(key);
      setSectionsWanted(true);
    },
    [courses]
  );

  const obuEdit: InspectorObuEdit | null = useMemo(() => {
    if (!inspected || isCombined || !activeBundle?.detail || activeBundle.detail.isDeclared) return null;
    const ref = inspected.refs.find((r) => !r.custom && r.planKey === activeBundle.key);
    const dpc = ref ? activeBundle.detail.courses.find((c) => c.id === ref.id) : undefined;
    if (!dpc?.editHref) return null;
    const bundle = activeBundle;
    const detail = activeBundle.detail;
    return {
      course: dpc,
      save: async ({ termLabel, note }) => {
        const next = await updateCourseOnUndeclaredPlan(detail, dpc, { termLabel, note }, inProgressCodes);
        const fresh = await refreshDetail(bundle, next);
        updateSandbox(bundle.key, (s) => {
          const moved = { ...s.movedTerms };
          delete moved[dpc.id];
          return { ...s, movedTerms: moved };
        });
        replaceDetail(bundle.key, fresh);
      },
    };
  }, [inspected, isCombined, activeBundle, inProgressCodes, refreshDetail, replaceDetail, updateSandbox]);

  const onPlanCodes = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of courses) if (c.status !== 'not_required' && !m.has(c.code)) m.set(c.code, c.term);
    return m;
  }, [courses]);

  /* ---------- Render ---------- */
  if (loading) {
    return (
      <div class="bi-root bi-dpb">
        <h1 class="bi-page-title">Degree plan</h1>
        <div class="bi-dpb-loading" role="status">
          <div class="bi-dpb-loadbar" aria-hidden="true">
            <span />
          </div>
          <p class="bi-muted">Reading your plans, class schedule, and substitutions from INFO.</p>
        </div>
      </div>
    );
  }

  if (!bundles.length) {
    return (
      <div class="bi-root bi-dpb">
        <h1 class="bi-page-title">Degree plan</h1>
        <div class="bi-callout bi-dpb-fail" data-tone="bad">
          <p>Couldn't load your degree plan.</p>
          <p class="bi-muted">{loadError || 'INFO returned no plans.'}</p>
          <p class="bi-actions-row">
            <button type="button" class="bi-btn bi-btn-sm" onClick={() => setNewPlanOpen(true)}>
              New plan
            </button>
            <button type="button" class="bi-btn bi-btn-sm" onClick={toggleStock}>
              {showStock ? 'Hide OBU page' : 'Show OBU page'}
            </button>
          </p>
        </div>
        {newPlanOpen && (
          <NewPlanDialog inProgressCodes={inProgressCodes} onCreated={onPlanCreated} onClose={() => setNewPlanOpen(false)} />
        )}
      </div>
    );
  }

  const headDetail = headBundle?.detail ?? null;
  const totalSandboxChanges = bundles.reduce((n, b) => {
    const s = sandboxes[b.key];
    return n + (s ? Object.keys(s.movedTerms).length + s.addedCourses.length : 0);
  }, 0);
  const canDeleteDraft = Boolean(activeBundle?.detail && !activeBundle.detail.isDeclared && activeBundle.detail.canDelete);
  const sectionsForInspected =
    inspected && classSched.status === 'ready' ? classSched.offerings.filter((o) => o.code === inspected.code) : null;
  const targetLabel = isCombined
    ? `Adds to your ${combinedBundles[0]?.label.toLowerCase()} plan`
    : `Adds to the ${activeBundle?.label.toLowerCase() ?? ''} plan`;

  return (
    <div class="bi-root bi-dpb">
      <header class="bi-dpb-head">
        <div class="bi-dpb-head-main">
          <h1 class="bi-page-title">Degree plan</h1>
          <p class="bi-page-sub">
            {isCombined ? (
              <>
                {combinedBundles.length} plans combined, {plural(overlapCodes.size, 'course')} {overlapCodes.size === 1 ? 'counts' : 'count'} toward both
              </>
            ) : (
              <>
                {titleCase(headDetail?.degree || headBundle?.summary.degree || '')}{' '}
                {titleCase(shortMajor(headDetail?.major || headBundle?.summary.major || ''))}
                {headDetail?.minor ? `, minor in ${titleCase(headDetail.minor)}` : ''}
              </>
            )}
          </p>
          <div class="bi-dpb-meta">
            {activeBundle?.isDraft && <span class="bi-state warn">Draft, not declared</span>}
            {!isCombined && headDetail?.catalogYear && <span>Catalog {headDetail.catalogYear}</span>}
            {gradTerm && <span>Graduation {gradTerm}</span>}
            {!isCombined && headDetail?.advisor && <span class="bi-sensitive">Advisor {headDetail.advisor}</span>}
            {!isCombined && headDetail?.approvalGrid && <span>{headDetail.approvalGrid}</span>}
            {catalog.status === 'error' && <span class="bi-state warn">Catalog unavailable, checks are off</span>}
          </div>
        </div>
        <div class="bi-dpb-head-side bi-no-print">
          <div class="bi-actions-row">
            {canDeleteDraft && (
              <button type="button" class="bi-btn bi-btn-quiet bi-btn-sm bi-dpb-danger" onClick={() => setDeleteOpen(true)}>
                Delete draft
              </button>
            )}
            <button type="button" class="bi-btn bi-btn-sm" onClick={() => setNewPlanOpen(true)}>
              New plan
            </button>
          </div>
          {bundles.length > 1 || bundles.some((b) => b.error) ? (
            <div class="bi-tabs bi-dpb-plan-switch" role="tablist" aria-label="Degree plan">
              {bundles.map((b) => (
                <button
                  key={b.key}
                  type="button"
                  role="tab"
                  aria-selected={view === b.key}
                  class={`bi-tab${view === b.key ? ' is-active' : ''}`}
                  onClick={() => setView(b.key)}
                  title={`${b.summary.degree} ${b.summary.major}`}
                >
                  {b.label}
                  <span class="bi-dpb-tab-sub">{b.isDraft ? titleCase(shortMajor(b.summary.major)) : b.summary.degree}</span>
                </button>
              ))}
              {combinedBundles.length > 1 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isCombined}
                  class={`bi-tab${isCombined ? ' is-active' : ''}`}
                  onClick={() => setView(COMBINED)}
                >
                  Combined
                </button>
              )}
            </div>
          ) : null}
        </div>
      </header>

      {activeBundle?.error && (
        <div class="bi-callout" data-tone="bad">
          Couldn't load this plan. {activeBundle.error}
        </div>
      )}

      {flash && (
        <div class="bi-callout bi-dpb-flash" data-tone={flash.tone} role="status">
          <span>{flash.text}</span>
          <div class="bi-actions-row">
            {flash.undo && (
              <button type="button" class="bi-btn bi-btn-sm" onClick={flash.undo}>
                Undo
              </button>
            )}
            <button type="button" class="bi-btn bi-btn-quiet bi-btn-sm" onClick={() => setFlash(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <nav class="bi-dpb-tabbar" role="tablist" aria-label="Builder sections">
        {(
          [
            ['roadmap', 'Roadmap'],
            ['timetable', 'Next term'],
            ['sandbox', 'Changes and export'],
          ] as Array<[TabKey, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            class={`bi-dpb-tabbtn${tab === k ? ' is-active' : ''}`}
            onClick={() => setTab(k)}
          >
            {label}
            {k === 'sandbox' && totalSandboxChanges > 0 && <span class="bi-dpb-count">{totalSandboxChanges}</span>}
            {k === 'timetable' && ownerSandbox.worksheetOfferings.length > 0 && (
              <span class="bi-dpb-count">{ownerSandbox.worksheetOfferings.length}</span>
            )}
          </button>
        ))}
      </nav>

      {tab === 'roadmap' && (
        <RoadmapTab
          courses={courses}
          columns={columns}
          termOptions={termOptions}
          currentTerm={currentTerm}
          sectionOrder={sectionOrder}
          overlapCodes={isCombined ? overlapCodes : new Set<string>()}
          isCombined={isCombined}
          issues={issues}
          catalogReady={catalog.status === 'ready'}
          residenceGoal={catalog.index?.rules.residence_hours ?? RESIDENCE_HOURS_GOAL}
          totalGoal={catalog.index?.rules.total_hours ?? TOTAL_HOURS_GOAL}
          upperGoal={catalog.index?.rules.junior_senior_hours ?? UPPER_HOURS_GOAL}
          onMove={moveCourse}
          onSwapTerms={swapTerms}
          onInspect={openInspector}
          onAdd={() => {
            setFillingSlot(null);
            setFinderOpen(true);
          }}
          unplacedAutoCount={realUnplacedCount}
          onAutoPopulate={autoPopulate}
        />
      )}

      {tab === 'timetable' && (
        <TimetableTab
          cs={classSched}
          catalog={catalog.index}
          courses={courses}
          worksheet={ownerSandbox.worksheetOfferings}
          worksheetTerm={ownerSandbox.worksheetTerm}
          neededCodes={neededCodes}
          onToggle={toggleOffering}
          onRemove={removeOfferingById}
        />
      )}

      {tab === 'sandbox' && (
        <SandboxTab
          bundles={bundles}
          perPlan={perPlan}
          sandboxes={sandboxes}
          worksheetOwner={worksheetOwner}
          showStock={showStock}
          onToggleStock={toggleStock}
          onReset={resetSandboxes}
        />
      )}

      {canSaveSemesters && tab !== 'timetable' && (
        <div class="bi-dpb-syncbar bi-no-print" role="region" aria-label="Save to INFO">
          <span>
            {plural(activeMoves.length, 'semester change')} ready to save to INFO
          </span>
          <button type="button" class="bi-btn bi-btn-sm bi-btn-primary" onClick={() => setSyncOpen(true)}>
            Review and save
          </button>
        </div>
      )}

      {inspected && (
        <CourseInspector
          course={inspected}
          courses={courses}
          issues={issues.get(inspected.key) ?? []}
          catalog={catalog.index}
          catalogYear={catalog.year}
          termOptions={termOptions}
          isCombined={isCombined}
          sections={sectionsForInspected}
          sectionsStatus={classSched.status}
          sectionsTerm={classSched.page?.semesterLabel ?? ''}
          worksheetIds={new Set(ownerSandbox.worksheetOfferings.map(offeringId))}
          obuEdit={obuEdit}
          onLoadSections={() => setSectionsWanted(true)}
          onToggleSection={(o) => toggleOffering(o, classSched.page?.semesterLabel || '')}
          onMove={moveCourse}
          onRemoveCustom={removeCustom}
          onClose={() => setInspectKey(null)}
        />
      )}

      {finderOpen && (
        <CourseFinder
          catalog={catalog.index}
          catalogStatus={catalog.status}
          catalogYear={catalog.year}
          termOptions={termOptions}
          sections={sectionOrder}
          onPlan={onPlanCodes}
          canAddToObu={canAddToObu}
          targetLabel={targetLabel}
          initialSection={fillingSlot?.sections[0]}
          initialTerm={fillingSlot?.term}
          slotLabel={fillingSlot ? fillingSlot.title : undefined}
          onAddSandbox={(req) => {
            addCustom(req.course, fillingSlot);
            setFinderOpen(false);
            setFillingSlot(null);
          }}
          onAddObu={addToObu}
          onClose={() => {
            setFinderOpen(false);
            setFillingSlot(null);
          }}
        />
      )}

      {newPlanOpen && (
        <NewPlanDialog inProgressCodes={inProgressCodes} onCreated={onPlanCreated} onClose={() => setNewPlanOpen(false)} />
      )}

      {syncOpen && activeBundle && (
        <ConfirmWrite
          title="Save semesters to INFO"
          sub={`Updates the planned semester for these courses on your ${activeBundle.label.toLowerCase()} plan in INFO. Nothing is sent to your advisor.`}
          confirmLabel="Save to INFO"
          busyLabel="Saving"
          wide
          onConfirm={saveSemesters}
          onClose={() => setSyncOpen(false)}
        >
          <ul class="bi-dpb-diff-list">
            {activeMoves.map((c) => (
              <li key={c.key}>
                <span class="bi-dpb-diff-kind">Move</span>
                <span class="bi-dpb-mono">{c.code}</span>
                <span class="bi-dpb-diff-title">{c.title}</span>
                <span class="bi-dpb-diff-terms">
                  <s>{c.stockTerm || 'Unplaced'}</s> to <strong>{c.term || 'Unplaced'}</strong>
                </span>
              </li>
            ))}
          </ul>
        </ConfirmWrite>
      )}

      {deleteOpen && activeBundle?.detail && canDeleteDraft && (
        <ConfirmWrite
          title="Delete this draft plan?"
          sub="Removes the draft from INFO for good. Your declared plans are not affected."
          confirmLabel="Delete draft"
          busyLabel="Deleting"
          danger
          onConfirm={deleteDraft}
          onClose={() => setDeleteOpen(false)}
        >
          <p>
            {titleCase(activeBundle.detail.degree)} {titleCase(shortMajor(activeBundle.detail.major))}, catalog{' '}
            {activeBundle.detail.catalogYear}, {plural(activeBundle.detail.courses.length, 'course')}.
          </p>
        </ConfirmWrite>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Confirm step for INFO writes                                        */
/* ------------------------------------------------------------------ */

function ConfirmWrite({
  title,
  sub,
  confirmLabel,
  busyLabel,
  danger,
  wide,
  onConfirm,
  onClose,
  children,
}: {
  wide?: boolean;
  title: string;
  sub: string;
  confirmLabel: string;
  busyLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  children: JSX.Element | JSX.Element[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(errText(err));
      setBusy(false);
    }
  };
  return (
    <Layer
      title={title}
      sub={sub}
      size={wide ? 'md' : 'sm'}
      busy={busy}
      onClose={onClose}
      footer={
        <div class="bi-dpb-layer-actions">
          <button type="button" class="bi-btn" onClick={onClose} disabled={busy} data-autofocus>
            Cancel
          </button>
          <button type="button" class={`bi-btn bi-btn-primary${danger ? ' bi-dpb-danger-fill' : ''}`} disabled={busy} onClick={() => void go()}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      }
    >
      {children}
      {error && (
        <p class="bi-callout" data-tone="bad">
          INFO didn't take it. {error}
        </p>
      )}
    </Layer>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 1: Roadmap & audit                                              */
/* ------------------------------------------------------------------ */

interface RoadmapTabProps {
  courses: RoadmapCourse[];
  columns: string[];
  termOptions: string[];
  currentTerm: string;
  sectionOrder: string[];
  overlapCodes: Set<string>;
  isCombined: boolean;
  issues: IssueMap;
  catalogReady: boolean;
  totalGoal: number;
  upperGoal: number;
  residenceGoal: number;
  onMove: (c: RoadmapCourse, term: string) => void;
  onSwapTerms: (fromTerm: string, toTerm: string) => void;
  onInspect: (key: string) => void;
  onAdd: () => void;
  unplacedAutoCount: number;
  onAutoPopulate: () => void;
}

function RoadmapTab(props: RoadmapTabProps) {
  const { courses, columns, currentTerm, issues } = props;
  const [hideNotRequired, setHideNotRequired] = useState(true);
  const [showPast, setShowPast] = useState(true);
  const [showIssues, setShowIssues] = useState(false);
  const [showAudit, setShowAudit] = useState(true);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragCol, setDragCol] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const visible = hideNotRequired ? courses.filter((c) => c.status !== 'not_required') : courses;
  const byTerm = new Map<string, RoadmapCourse[]>();
  for (const t of columns) byTerm.set(t, []);
  const transferCourses: RoadmapCourse[] = [];
  const unplaced: RoadmapCourse[] = [];
  for (const c of visible) {
    if (isTransferBucketCourse(c)) {
      transferCourses.push(c);
    } else if (!c.term) {
      unplaced.push(c);
    } else {
      if (!byTerm.has(c.term)) byTerm.set(c.term, []);
      byTerm.get(c.term)!.push(c);
    }
  }
  const orderedTerms = Array.from(byTerm.keys()).sort(compareTerms);
  const pastCount = orderedTerms.filter((t) => compareTerms(t, currentTerm) < 0).length + (transferCourses.length > 0 ? 1 : 0);
  const shownTerms = showPast ? orderedTerms : orderedTerms.filter((t) => compareTerms(t, currentTerm) >= 0);
  const notRequiredCount = courses.filter((c) => c.status === 'not_required').length;
  const issueCount = Array.from(issues.values()).reduce((n, l) => n + l.length, 0);
  const flagged = courses.filter((c) => issues.has(c.key)).sort((a, b) => (a.term || '~').localeCompare(b.term || '~') || a.code.localeCompare(b.code));

  const dropCourse = (term: string, key: string) => {
    const dragged = courses.find((c) => c.key === (key || dragKey));
    if (dragged && dragged.isEditable && dragged.term !== term) props.onMove(dragged, term);
    setDragKey(null);
  };

  const dropCol = (toTerm: string, fromTerm: string) => {
    const src = fromTerm || dragCol || '';
    if (src && toTerm && src !== toTerm) props.onSwapTerms(src, toTerm);
    setDragCol(null);
  };

  const handleBoardDragOver = (e: DragEvent) => {
    const el = boardRef.current;
    if (!el || (!dragKey && !dragCol)) return;
    const rect = el.getBoundingClientRect();
    const edge = 72;
    if (e.clientX < rect.left + edge) {
      el.scrollLeft -= 18;
    } else if (e.clientX > rect.right - edge) {
      el.scrollLeft += 18;
    }
  };

  const columnProps = {
    currentTerm,
    termOptions: props.termOptions,
    overlapCodes: props.overlapCodes,
    isCombined: props.isCombined,
    issues,
    dragKey,
    dragCol,
    onMove: props.onMove,
    onInspect: props.onInspect,
    onDragStart: setDragKey,
    onColDragStart: setDragCol,
    onDrop: dropCourse,
    onColDrop: dropCol,
  };

  return (
    <div class={`bi-dpb-split${showAudit ? '' : ' is-solo'}`}>
      <section class="bi-dpb-pane" aria-label="Semester roadmap">
        <div class="bi-dpb-pane-head">
          <h2 class="bi-dpb-h2">By semester</h2>
          <div class="bi-actions-row bi-no-print">
            {issueCount > 0 && (
              <button
                type="button"
                class={`bi-chip bi-dpb-issues-chip${showIssues ? ' is-active' : ''}`}
                aria-pressed={showIssues}
                aria-controls="bi-dpb-issues"
                onClick={() => setShowIssues(!showIssues)}
              >
                {plural(issueCount, 'issue')}
              </button>
            )}
            {props.catalogReady && issueCount === 0 && <span class="bi-state ok">No plan issues</span>}
            {pastCount > 0 && (
              <button type="button" class={`bi-chip${showPast ? '' : ' is-active'}`} aria-pressed={!showPast} onClick={() => setShowPast(!showPast)}>
                Hide past terms
              </button>
            )}
            {notRequiredCount > 0 && (
              <button
                type="button"
                class={`bi-chip${hideNotRequired ? ' is-active' : ''}`}
                aria-pressed={hideNotRequired}
                onClick={() => setHideNotRequired(!hideNotRequired)}
              >
                Hide not required, {notRequiredCount}
              </button>
            )}
            <button type="button" class="bi-chip bi-dpb-audit-toggle" aria-pressed={!showAudit} onClick={() => setShowAudit(!showAudit)}>
              {showAudit ? 'Hide requirements' : 'Show requirements'}
            </button>
            {props.unplacedAutoCount > 0 && (
              <button
                type="button"
                class="bi-btn bi-btn-sm"
                title="Place unplaced courses into future semesters using catalog prerequisites and offering patterns"
                onClick={props.onAutoPopulate}
              >
                Auto-populate
              </button>
            )}
            <button type="button" class="bi-btn bi-btn-sm bi-btn-primary" onClick={props.onAdd}>
              Add course
            </button>
          </div>
        </div>

        {showIssues && flagged.length > 0 && (
          <div id="bi-dpb-issues" class="bi-dpb-issues" role="region" aria-label="Plan issues">
            <ul>
              {flagged.map((c) => (
                <li key={c.key}>
                  <button type="button" class="bi-dpb-issue-row" onClick={() => props.onInspect(c.key)}>
                    <span class="bi-dpb-issue-course">
                      <span class="bi-strong">{c.code}</span> <span class="bi-dpb-muted">{c.term || 'Unplaced'}</span>
                    </span>
                    <span class="bi-dpb-issue-msgs">
                      {(issues.get(c.key) ?? []).map((i) => (
                        <span key={i.kind + i.message}>
                          <span class={`bi-state ${i.severity === 'warn' ? 'warn' : ''}`}>{ISSUE_LABEL[i.kind]}</span> {i.message}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p class="bi-dpb-hint bi-no-print">
          Drag a course to another semester, drag a future semester header to swap terms, or click a card for details.
        </p>

        <div
          ref={boardRef}
          class={`bi-dpb-board${dragKey ? ' is-dragging' : ''}${dragCol ? ' is-col-dragging' : ''}`}
          onDragOver={handleBoardDragOver}
        >
          {showPast && transferCourses.length > 0 && (
            <TermColumn key={TRANSFER_COL} term={TRANSFER_COL} courses={transferCourses} {...columnProps} />
          )}
          {shownTerms.map((term) => (
            <TermColumn key={term} term={term} courses={byTerm.get(term) ?? []} {...columnProps} />
          ))}
          <TermColumn
            term=""
            courses={unplaced}
            unplacedAutoCount={props.unplacedAutoCount}
            onAutoPopulate={props.onAutoPopulate}
            {...columnProps}
          />
        </div>
      </section>

      {showAudit && (
        <AuditPane
          courses={courses}
          sectionOrder={props.sectionOrder}
          overlapCodes={props.overlapCodes}
          isCombined={props.isCombined}
          totalGoal={props.totalGoal}
          upperGoal={props.upperGoal}
          residenceGoal={props.residenceGoal}
          onInspect={props.onInspect}
        />
      )}
    </div>
  );
}

interface TermColumnProps {
  term: string;
  courses: RoadmapCourse[];
  currentTerm: string;
  termOptions: string[];
  overlapCodes: Set<string>;
  isCombined: boolean;
  issues: IssueMap;
  dragKey: string | null;
  dragCol: string | null;
  onMove: (c: RoadmapCourse, term: string) => void;
  onInspect: (key: string) => void;
  onDragStart: (key: string | null) => void;
  onColDragStart: (term: string | null) => void;
  onDrop: (term: string, key: string) => void;
  onColDrop: (toTerm: string, fromTerm: string) => void;
  unplacedAutoCount?: number;
  onAutoPopulate?: () => void;
}

function TermColumn(props: TermColumnProps) {
  const { term, courses, currentTerm, dragKey, dragCol } = props;
  const [over, setOver] = useState<'none' | 'course' | 'col'>('none');
  const isUnplaced = term === '';
  const isTransfer = term === TRANSFER_COL;
  const cmp = isUnplaced ? 1 : isTransfer ? -1 : compareTerms(term, currentTerm);
  const isPast = isTransfer || (!isUnplaced && cmp < 0);
  const isCurrent = !isUnplaced && !isTransfer && cmp === 0;
  const isFuture = !isUnplaced && !isTransfer && cmp > 0;
  const hasEditable = courses.some((c) => c.isEditable);
  const canDragCol = isFuture && hasEditable;
  const hours = courses.reduce((n, c) => n + (c.status === 'not_required' ? 0 : c.hours), 0);
  const overload = !isUnplaced && !isTransfer && hours > OVERLOAD_HOURS;
  const partTime = isFuture && isRegularTerm(term) && hours > 0 && hours < FULL_TIME_HOURS;

  const isCourseDrag = (e: DragEvent) =>
    !isPast && (Boolean(dragKey) || Boolean(e.dataTransfer?.types.includes(DRAG_TYPE)));
  const isColDrag = (e: DragEvent) =>
    isFuture &&
    (Boolean(dragCol && dragCol !== term) || Boolean(e.dataTransfer?.types.includes(COL_DRAG_TYPE)));

  const sorted = [...courses].sort((a, b) => {
    if (isTransfer) {
      const tc = compareTerms(a.term || 'Fall 9999', b.term || 'Fall 9999');
      if (tc !== 0) return tc;
      return a.code.localeCompare(b.code);
    }
    const r = STATUS_RANK[b.status] - STATUS_RANK[a.status];
    return r !== 0 ? r : a.code.localeCompare(b.code);
  });

  return (
    <div
      class={`bi-dpb-term${isCurrent ? ' is-current' : ''}${isPast ? ' is-past' : ''}${isTransfer ? ' is-transfer' : ''}${
        isUnplaced ? ' is-unplaced' : ''
      }${over === 'course' ? ' is-drop' : ''}${over === 'col' ? ' is-col-drop' : ''}${dragCol === term ? ' is-col-dragging' : ''}`}
      onDragOver={(e) => {
        if (isColDrag(e)) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          if (over !== 'col') setOver('col');
        } else if (isCourseDrag(e)) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          if (over !== 'course') setOver('course');
        }
      }}
      onDragLeave={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!next || !(e.currentTarget as HTMLElement).contains(next)) setOver('none');
      }}
      onDrop={(e) => {
        const colSrc = e.dataTransfer?.getData(COL_DRAG_TYPE) || dragCol || '';
        if (isFuture && colSrc) {
          e.preventDefault();
          setOver('none');
          props.onColDrop(term, colSrc);
          return;
        }
        if (isCourseDrag(e)) {
          e.preventDefault();
          setOver('none');
          props.onDrop(term, e.dataTransfer?.getData(DRAG_TYPE) || '');
        }
      }}
    >
      <div
        class={`bi-dpb-term-head${canDragCol ? ' is-col-draggable' : ''}`}
        draggable={canDragCol}
        title={canDragCol ? `Drag to swap ${term} with another future semester` : undefined}
        onDragStart={(e) => {
          if (!canDragCol) return;
          e.dataTransfer?.setData(COL_DRAG_TYPE, term);
          e.dataTransfer?.setData('text/plain', term);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          props.onColDragStart(term);
        }}
        onDragEnd={() => props.onColDragStart(null)}
      >
        <div class="bi-dpb-term-title">
          <div class="bi-dpb-term-name">
            {canDragCol && (
              <svg class="bi-dpb-grip" width="10" height="14" viewBox="0 0 10 14" aria-hidden="true">
                <circle cx="3" cy="3" r="1.1" fill="currentColor" />
                <circle cx="7" cy="3" r="1.1" fill="currentColor" />
                <circle cx="3" cy="7" r="1.1" fill="currentColor" />
                <circle cx="7" cy="7" r="1.1" fill="currentColor" />
                <circle cx="3" cy="11" r="1.1" fill="currentColor" />
                <circle cx="7" cy="11" r="1.1" fill="currentColor" />
              </svg>
            )}
            <span>{isTransfer ? 'Transfer' : isUnplaced ? 'Unplaced' : term}</span>
          </div>
          {isTransfer && <div class="bi-dpb-term-tag">Transfer & credit by exam</div>}
          {isCurrent && <div class="bi-dpb-term-tag">Current term</div>}
          {isUnplaced && <div class="bi-dpb-term-tag">Drop here to clear a semester</div>}
        </div>
        <div class="bi-dpb-term-hrs">
          <span class={overload ? 'is-warn' : partTime ? 'is-soft-warn' : ''}>{fmtHrs(hours)}</span>
          <small>hrs</small>
        </div>
      </div>
      {overload && <div class="bi-dpb-term-warn">Over {OVERLOAD_HOURS} hours. Needs overload approval.</div>}
      {partTime && <div class="bi-dpb-term-warn is-soft">Under {FULL_TIME_HOURS} hours, so part-time.</div>}
      {isUnplaced && (props.unplacedAutoCount ?? 0) > 0 && props.onAutoPopulate && (
        <div class="bi-dpb-term-action bi-no-print">
          <button type="button" class="bi-btn bi-btn-sm" onClick={props.onAutoPopulate}>
            Auto-populate {plural(props.unplacedAutoCount ?? 0, 'course')}
          </button>
        </div>
      )}

      <div class="bi-dpb-term-body">
        {sorted.length === 0 && <div class="bi-dpb-empty">{isUnplaced ? 'Everything has a semester.' : 'Drop courses here'}</div>}
        {sorted.map((c) => (
          <CourseCard
            key={c.key}
            course={c}
            currentTerm={currentTerm}
            inTransfer={isTransfer}
            issues={props.issues.get(c.key) ?? []}
            isOverlap={props.overlapCodes.has(c.code) || (props.isCombined && c.planLabels.length > 1)}
            isCombined={props.isCombined}
            isDragging={dragKey === c.key}
            onMove={props.onMove}
            onInspect={props.onInspect}
            onDragStart={props.onDragStart}
          />
        ))}
      </div>
    </div>
  );
}

interface CourseCardProps {
  course: RoadmapCourse;
  currentTerm: string;
  inTransfer: boolean;
  issues: CourseCheckIssue[];
  isOverlap: boolean;
  isCombined: boolean;
  isDragging: boolean;
  onMove: (c: RoadmapCourse, term: string) => void;
  onInspect: (key: string) => void;
  onDragStart: (key: string | null) => void;
}

function deptSwatchIndex(dept: string): number {
  let h = 0;
  for (let i = 0; i < dept.length; i++) h = (h * 31 + dept.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function CourseCard({ course: c, currentTerm, inTransfer, issues, isOverlap, isCombined, isDragging, onMove, onInspect, onDragStart }: CourseCardProps) {
  const isRegistered = c.status === 'in_progress' && Boolean(c.term) && compareTerms(c.term, currentTerm) > 0;
  const hint = c.isEditable && !issues.some((i) => i.kind === 'offered') ? offeredHint(c.catalog) : '';
  const warnCount = issues.filter((i) => i.severity === 'warn').length;
  const kinds = Array.from(new Set(issues.map((i) => i.kind)));
  const deptKey = hasRealCode(c.code) ? c.code.split(' ')[0] : '';
  const sw = deptKey ? ` ${swatchClass(deptSwatchIndex(deptKey))}` : '';

  return (
    <article
      class={`bi-dpb-course is-${c.status}${sw}${c.isPlaceholder ? ' is-placeholder' : ''}${c.isMoved ? ' is-moved' : ''}${
        c.isCustom ? ' is-custom' : ''
      }${warnCount ? ' has-warn' : ''}${isDragging ? ' is-dragging' : ''}${c.isEditable && !c.isPlaceholder ? ' is-draggable' : ''}`}
      draggable={c.isEditable && !c.isPlaceholder}
      onDragStart={(e) => {
        if (!c.isEditable || c.isPlaceholder) return;
        e.stopPropagation();
        e.dataTransfer?.setData(DRAG_TYPE, c.key);
        e.dataTransfer?.setData('text/plain', c.code);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        onDragStart(c.key);
      }}
      onDragEnd={() => onDragStart(null)}
    >
      <button type="button" class="bi-dpb-course-open" onClick={() => onInspect(c.key)} aria-haspopup="dialog">
        <span class="bi-dpb-course-top">
          <span class="bi-dpb-course-code">{c.code}</span>
          <span class="bi-dpb-course-hrs">{c.isPlaceholder ? 'Pick' : `${fmtHrs(c.hours)}h`}</span>
        </span>
        <span class="bi-dpb-course-title">{c.title}</span>
      </button>
      {c.isPlaceholder ? (
        <div class="bi-dpb-badges">
          <span class="bi-state plan">Click to choose from catalog</span>
        </div>
      ) : (
        <div class="bi-dpb-badges">
          <span class={`bi-state ${STATUS_TONE[c.status]}`}>
            {isRegistered ? 'Registered' : STATUS_LABEL[c.status]}
            {c.grade && (c.status === 'completed' || c.status === 'transfer') ? `, ${c.grade}` : ''}
            {inTransfer && c.term ? ` · ${c.term}` : ''}
          </span>
          {kinds.map((k) => {
            const sev = issues.find((i) => i.kind === k)?.severity;
            return (
              <span key={k} class={`bi-state ${sev === 'warn' ? 'warn' : ''} bi-dpb-flag`} title={issues.filter((i) => i.kind === k).map((i) => i.message).join(' ')}>
                {ISSUE_LABEL[k]}
              </span>
            );
          })}
          {isOverlap && <span class="bi-state plan">Both</span>}
          {c.isMoved && (
            <button
              type="button"
              class="bi-dpb-undo-inline bi-no-print"
              onClick={(e) => {
                e.stopPropagation();
                onMove(c, c.stockTerm);
              }}
            >
              Undo
            </button>
          )}
          {c.isCustom && <span class="bi-state warn">Added</span>}
          {isCombined && !isOverlap && c.planLabels.length === 1 && <span class="bi-state">{c.planLabels[0]}</span>}
          {hint && <span class="bi-state">{hint}</span>}
        </div>
      )}
      {(c.transferSource || c.substitution) && (
        <ul class="bi-dpb-notes">
          {c.transferSource && <li>{c.transferSource}</li>}
          {c.substitution && <li>Sub: {c.substitution}</li>}
        </ul>
      )}
    </article>
  );
}

function StackedBar({ earned, inProgress, planned, goal }: { earned: number; inProgress: number; planned: number; goal: number }) {
  const e = pct(earned, goal);
  const i = Math.min(100 - e, pct(inProgress, goal));
  const p = Math.min(100 - e - i, pct(planned, goal));
  return (
    <div
      class="bi-dpb-bar"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={earned}
      aria-label={`${fmtHrs(earned)} of ${fmtHrs(goal)} hours earned`}
    >
      <span class="bi-dpb-bar-earned" style={{ width: `${e}%` }} />
      <span class="bi-dpb-bar-progress" style={{ width: `${i}%` }} />
      <span class="bi-dpb-bar-planned" style={{ width: `${p}%` }} />
    </div>
  );
}

function AuditPane({
  courses,
  sectionOrder,
  overlapCodes,
  isCombined,
  totalGoal,
  upperGoal,
  residenceGoal,
  onInspect,
}: {
  courses: RoadmapCourse[];
  sectionOrder: string[];
  overlapCodes: Set<string>;
  isCombined: boolean;
  totalGoal: number;
  upperGoal: number;
  residenceGoal: number;
  onInspect: (key: string) => void;
}) {
  const stats = useMemo(() => computeSectionStats(courses, sectionOrder), [courses, sectionOrder]);
  const [openSet, setOpenSet] = useState<Set<string> | null>(null);
  const expanded = openSet ?? new Set(stats.filter((s) => s.total - s.earned > 0 && s.total > 0).slice(0, 2).map((s) => s.name));
  const toggle = (name: string) => {
    const next = new Set(expanded);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setOpenSet(next);
  };

  const total = milestone(courses, () => true);
  const upper = milestone(courses, (c) => c.isUpper);
  const residence = milestone(courses, (c) => c.status !== 'transfer' && !c.transferSource);

  return (
    <aside class="bi-dpb-pane bi-dpb-audit" aria-label="Requirement audit">
      <div class="bi-dpb-pane-head">
        <h2 class="bi-dpb-h2">Requirements</h2>
      </div>

      <div class="bi-dpb-milestones">
        <Milestone label="Total hours" goal={totalGoal} {...total} />
        <Milestone label="Junior and senior level hours" goal={upperGoal} {...upper} />
        <Milestone label="Hours at OBU" goal={residenceGoal} {...residence} />
        <div class="bi-dpb-legend">
          <span>
            <i class="bi-dpb-dot is-earned" /> Earned
          </span>
          <span>
            <i class="bi-dpb-dot is-progress" /> In progress
          </span>
          <span>
            <i class="bi-dpb-dot is-planned" /> Planned
          </span>
        </div>
        {isCombined && overlapCodes.size > 0 && (
          <div class="bi-dpb-overlap-note">
            {plural(overlapCodes.size, 'course')} {overlapCodes.size === 1 ? 'counts' : 'count'} toward both plans.
          </div>
        )}
      </div>

      <div class="bi-dpb-audit-list">
        {stats.map((s) => {
          const isOpen = expanded.has(s.name);
          const done = s.total > 0 && s.earned >= s.total;
          const remaining = Math.max(0, s.total - s.earned - s.inProgress - s.planned);
          return (
            <div key={s.name} class={`bi-dpb-req${isOpen ? ' is-open' : ''}`}>
              <button type="button" class="bi-dpb-req-head" aria-expanded={isOpen} onClick={() => toggle(s.name)}>
                <span class="bi-dpb-req-chevron" aria-hidden="true" />
                <span class="bi-dpb-req-name">{sectionLabel(s.name)}</span>
                {done ? (
                  <span class="bi-state ok">Complete</span>
                ) : (
                  <span class="bi-dpb-req-hrs">
                    {fmtHrs(s.earned)} of {fmtHrs(s.total)}
                  </span>
                )}
              </button>
              <StackedBar earned={s.earned} inProgress={s.inProgress} planned={s.planned} goal={Math.max(s.total, 0.0001)} />
              <div class="bi-dpb-req-sub">
                {fmtHrs(s.earned)} earned, {fmtHrs(s.inProgress)} in progress, {fmtHrs(s.planned)} planned
                {remaining > 0 && <span class="is-warn">, {fmtHrs(remaining)} without a semester</span>}
              </div>
              {isOpen && (
                <ul class="bi-dpb-req-courses">
                  {[...s.courses]
                    .sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status] || a.code.localeCompare(b.code))
                    .map((c) => (
                      <li key={c.key} class={`is-${c.status}`}>
                        <button type="button" class="bi-dpb-req-course" onClick={() => onInspect(c.key)}>
                          <span class="bi-dpb-req-code">{c.code}</span>
                          <span class="bi-dpb-req-title">{c.title}</span>
                        </button>
                        <span class={`bi-state bi-dpb-req-term ${STATUS_TONE[c.status]}`}>
                          {c.status === 'not_required'
                            ? 'Not required'
                            : c.status === 'completed' || c.status === 'transfer'
                              ? STATUS_LABEL[c.status]
                              : c.term || STATUS_LABEL[c.status]}
                          {overlapCodes.has(c.code) && <span class="bi-dpb-req-both">Both plans</span>}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function Milestone({ label, goal, earned, inProgress, planned }: { label: string; goal: number; earned: number; inProgress: number; planned: number }) {
  const projected = earned + inProgress + planned;
  return (
    <div class="bi-dpb-milestone">
      <div class="bi-dpb-milestone-top">
        <span class="bi-stat-label">{label}</span>
        <span class="bi-dpb-milestone-val">
          <strong>{fmtHrs(earned)}</strong> of {goal}
        </span>
      </div>
      <StackedBar earned={earned} inProgress={inProgress} planned={planned} goal={goal} />
      <div class="bi-dpb-req-sub">
        {projected >= goal ? (
          <span class="is-ok">On track. This plan reaches {fmtHrs(projected)}.</span>
        ) : (
          <span class="is-warn">
            {fmtHrs(goal - projected)} short. This plan reaches {fmtHrs(projected)}.
          </span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 2: Next-term timetable                                          */
/* ------------------------------------------------------------------ */

function TimetableTab({
  cs,
  catalog,
  courses,
  worksheet,
  worksheetTerm,
  neededCodes,
  onToggle,
  onRemove,
}: {
  cs: ClassSchedHook;
  catalog: CatalogIndex | null;
  courses: RoadmapCourse[];
  worksheet: ClassSchedOffering[];
  worksheetTerm: string;
  neededCodes: Set<string>;
  onToggle: (o: ClassSchedOffering, semesterLabel: string) => void;
  onRemove: (id: string) => void;
}) {
  const swatchByCode = new Map<string, number>();
  for (const o of worksheet) if (!swatchByCode.has(o.code)) swatchByCode.set(o.code, swatchByCode.size);
  const titleFor = (o: ClassSchedOffering) => courseTitle(lookupCatalogCourse(catalog, o.code), o.title);

  const items: TimetableBlockItem[] = worksheet.map((o) => ({
    id: offeringId(o),
    code: o.code,
    title: titleFor(o),
    room: o.room,
    instructor: o.instructor,
    dayCodes: o.dayCodes,
    startMin: o.startMin,
    endMin: o.endMin,
    swatchIndex: swatchByCode.get(o.code) ?? 0,
  }));

  const totalCredits = worksheet.reduce((n, o) => n + o.credits, 0);
  let conflicts = 0;
  for (let i = 0; i < worksheet.length; i++) {
    for (let j = i + 1; j < worksheet.length; j++) if (coursesConflict(worksheet[i], worksheet[j])) conflicts++;
  }
  const chapelClash = worksheet.filter(clashesChapel);
  const semesterLabel = cs.page?.semesterLabel || '';
  const termMismatch = Boolean(worksheetTerm && semesterLabel && worksheetTerm !== semesterLabel && worksheet.length);
  const tone = conflicts > 0 || chapelClash.length > 0 ? 'bad' : termMismatch ? 'warn' : '';

  return (
    <div class="bi-dpb-split bi-dpb-split-tt">
      <section class="bi-dpb-pane bi-dpb-worksheet" aria-label="Worksheet">
        <div class="bi-dpb-pane-head">
          <div>
            <h2 class="bi-dpb-h2">Worksheet{worksheetTerm ? ` for ${worksheetTerm}` : ''}</h2>
            <p class="bi-dpb-pane-sub">
              {plural(worksheet.length, 'section')}, {hoursLabel(totalCredits)}
              {conflicts > 0 && <span class="is-danger">, {plural(conflicts, 'time conflict')}</span>}
            </p>
          </div>
          <button type="button" class="bi-btn bi-btn-sm bi-no-print" onClick={() => window.print()} disabled={!worksheet.length}>
            Print worksheet
          </button>
        </div>

        {tone && (
          <div class="bi-callout" data-tone={tone}>
            {termMismatch && (
              <p>
                This worksheet is for {worksheetTerm}. INFO is listing {semesterLabel} right now.
              </p>
            )}
            {conflicts > 0 && <p>Dashed blocks overlap. Pick a different section for one of them.</p>}
            {chapelClash.length > 0 && (
              <p>
                {chapelClash.map((o) => o.code).join(', ')} {chapelClash.length === 1 ? 'meets' : 'meet'} during Tuesday chapel.
              </p>
            )}
          </div>
        )}

        {worksheet.length > 0 ? (
          <div class="bi-table-wrap">
            <table class="bi-table bi-dpb-ws-table">
              <thead>
                <tr>
                  <th class="sw">
                    <span class="bi-sr">Color</span>
                  </th>
                  <th>Course</th>
                  <th>Days and time</th>
                  <th>Room</th>
                  <th>Instructor</th>
                  <th class="num">Hours</th>
                  <th class="bi-no-print">
                    <span class="bi-sr">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {worksheet.map((o) => (
                  <tr key={offeringId(o)}>
                    <td class="sw">
                      <span class={`bi-swatch ${swatchClass(swatchByCode.get(o.code) ?? 0)}`} />
                    </td>
                    <td>
                      <span class="bi-strong">{o.code}</span> <span class="bi-muted bi-small">seq {o.seq}</span>
                      <div class="bi-cell-sub">{titleFor(o)}</div>
                    </td>
                    <td class="bi-nowrap">{meetingLabel(o)}</td>
                    <td>{o.room || 'TBA'}</td>
                    <td>{o.instructor || 'Staff'}</td>
                    <td class="num">{fmtHrs(o.credits)}</td>
                    <td class="num bi-no-print">
                      <button type="button" class="bi-btn bi-btn-quiet bi-btn-sm" onClick={() => onRemove(offeringId(o))}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td />
                  <td colSpan={4}>Total</td>
                  <td class="num">{fmtHrs(totalCredits)}</td>
                  <td class="bi-no-print" />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div class="bi-empty">
            <p>No sections yet.</p>
            <p class="bi-small">Add sections from the course listing to see your week.</p>
          </div>
        )}

        <div class="bi-dpb-cal">
          <TimetableGrid items={items} showChapel onRemove={onRemove} />
        </div>

        <p class="bi-dpb-fineprint">This worksheet lives in your browser only. Register through OBU as usual.</p>
      </section>

      <SectionFinder cs={cs} catalog={catalog} courses={courses} worksheet={worksheet} neededCodes={neededCodes} onToggle={onToggle} />
    </div>
  );
}

function SectionFinder({
  cs,
  catalog,
  courses,
  worksheet,
  neededCodes,
  onToggle,
}: {
  cs: ClassSchedHook;
  catalog: CatalogIndex | null;
  courses: RoadmapCourse[];
  worksheet: ClassSchedOffering[];
  neededCodes: Set<string>;
  onToggle: (o: ClassSchedOffering, semesterLabel: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [fitsOnly, setFitsOnly] = useState(false);
  const [neededOnly, setNeededOnly] = useState(false);
  const [limit, setLimit] = useState(FINDER_PAGE_SIZE);

  const addedIds = useMemo(() => new Set(worksheet.map(offeringId)), [worksheet]);

  // Courses done or underway before next term, for the prerequisite line.
  const have = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.status !== 'completed' && c.status !== 'transfer' && c.status !== 'in_progress') continue;
      if (catalog) for (const eq of getEquivalentCodes(catalog, c.code)) set.add(eq);
      else set.add(c.code);
    }
    return set;
  }, [courses, catalog]);

  const depts = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of cs.offerings) if (!m.has(o.dept)) m.set(o.dept, o.departmentName);
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [cs.offerings]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = cs.offerings.filter((o) => {
      if (dept && o.dept !== dept) return false;
      if (openOnly && (o.isFull || o.openSeats <= 0)) return false;
      if (neededOnly && !neededCodes.has(o.code)) return false;
      if (fitsOnly) {
        const id = offeringId(o);
        if (clashesChapel(o)) return false;
        if (worksheet.some((w) => offeringId(w) !== id && coursesConflict(o, w))) return false;
      }
      if (q) {
        const catTitle = lookupCatalogCourse(catalog, o.code)?.title ?? '';
        const hay = `${o.code} ${o.dept}${o.course} ${o.title} ${catTitle} ${o.instructor} ${o.seq} ${o.room}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const map = new Map<string, ClassSchedOffering[]>();
    for (const o of filtered) {
      const list = map.get(o.code);
      if (list) list.push(o);
      else map.set(o.code, [o]);
    }
    return Array.from(map.entries());
  }, [cs.offerings, query, dept, openOnly, fitsOnly, neededOnly, neededCodes, worksheet, catalog]);

  useEffect(() => setLimit(FINDER_PAGE_SIZE), [query, dept, openOnly, fitsOnly, neededOnly]);

  const page = cs.page;
  const allLoaded = page ? cs.pagesLoaded >= page.totalPages : false;
  const sectionCount = groups.reduce((n, [, l]) => n + l.length, 0);

  return (
    <aside class="bi-dpb-pane bi-dpb-finder bi-no-print" aria-label="Live section finder">
      <div class="bi-dpb-pane-head">
        <div>
          <h2 class="bi-dpb-h2">Course listing</h2>
          <p class="bi-dpb-pane-sub">
            {cs.status === 'ready' && page
              ? page.totalPages > 1
                ? `${page.semesterLabel}, ${cs.pagesLoaded} of ${page.totalPages} pages loaded`
                : page.semesterLabel
              : cs.status === 'error'
                ? "Couldn't load the course listing"
                : 'Loading the course listing'}
          </p>
        </div>
        {page && page.totalPages > 1 && !allLoaded && (
          <button type="button" class="bi-btn bi-btn-sm" onClick={() => void cs.loadAll()} disabled={cs.loadingAll}>
            {cs.loadingAll ? `Loading ${cs.pagesLoaded} of ${page.totalPages}` : `Load all ${page.totalPages} pages`}
          </button>
        )}
      </div>

      {cs.status === 'error' && (
        <div class="bi-callout" data-tone="bad">
          <p>{cs.error}</p>
          <p>
            <button type="button" class="bi-btn bi-btn-sm" onClick={cs.retry}>
              Try again
            </button>
          </p>
        </div>
      )}

      <div class="bi-dpb-filters">
        <input
          type="search"
          class="bi-input bi-dpb-search"
          placeholder="Search code, title, or instructor"
          aria-label="Search sections"
          value={query}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
        />
        <select class="bi-input" aria-label="Department" value={dept} onChange={(e) => setDept((e.currentTarget as HTMLSelectElement).value)}>
          <option value="">All departments</option>
          {depts.map(([d, name]) => (
            <option key={d} value={d}>
              {d}
              {name ? ` ${titleCase(name)}` : ''}
            </option>
          ))}
        </select>
        <div class="bi-dpb-chips">
          <button type="button" class={`bi-chip${openOnly ? ' is-active' : ''}`} aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)}>
            Open seats
          </button>
          <button type="button" class={`bi-chip${fitsOnly ? ' is-active' : ''}`} aria-pressed={fitsOnly} onClick={() => setFitsOnly(!fitsOnly)}>
            Fits my schedule
          </button>
          <button
            type="button"
            class={`bi-chip${neededOnly ? ' is-active' : ''}`}
            aria-pressed={neededOnly}
            onClick={() => setNeededOnly(!neededOnly)}
            title="Courses this degree plan still lists as planned or without a semester"
          >
            On my degree plan{neededCodes.size ? `, ${neededCodes.size}` : ''}
          </button>
        </div>
        {cs.status === 'ready' && (
          <div class="bi-dpb-muted bi-dpb-count-line">
            {plural(groups.length, 'course')}, {plural(sectionCount, 'section')}
            {!allLoaded && page && page.totalPages > 1 ? ' on loaded pages' : ''}
          </div>
        )}
      </div>

      <div class="bi-dpb-finder-list">
        {cs.status === 'loading' && <div class="bi-dpb-empty">Loading sections</div>}
        {cs.status === 'ready' && groups.length === 0 && (
          <div class="bi-dpb-empty">
            No sections match.{!allLoaded && page && page.totalPages > 1 ? ' Load all pages to search the rest.' : ''}
          </div>
        )}
        {groups.slice(0, limit).map(([code, list]) => {
          const cat = lookupCatalogCourse(catalog, code);
          const prereqMet = cat?.prereq && catalog ? evaluatePrereqExpr(cat.prereq, have, catalog) : true;
          const missing =
            cat?.prereq && catalog && !prereqMet
              ? prereqLeaves(cat.prereq).filter((p) => !Array.from(getEquivalentCodes(catalog, p)).some((e) => have.has(e)))
              : [];
          return (
            <div key={code} class="bi-dpb-offer-group">
              <div class="bi-dpb-offer-head">
                <span class="bi-dpb-course-code">{code}</span>
                <span class="bi-dpb-offer-title">{courseTitle(cat, list[0].title)}</span>
                <span class="bi-dpb-muted">{hoursLabel(list[0].credits)}</span>
                {neededCodes.has(code) && <span class="bi-state plan">On your plan</span>}
                {cat?.prereq && (
                  <span class={`bi-state ${prereqMet ? 'ok' : 'warn'}`} title={formatPrereqExpr(cat.prereq)}>
                    {prereqMet ? 'Prereqs met' : `Needs ${missing.slice(0, 2).join(', ')}${missing.length > 2 ? ', more' : ''}`}
                  </span>
                )}
              </div>
              {cat && (cat.desc || cat.prereq || cat.offered) && (
                <details class="bi-dpb-offer-more">
                  <summary>Course details</summary>
                  {cat.desc && <p>{cat.desc}</p>}
                  {cat.prereq && <p class="bi-dpb-muted">Prerequisites: {formatPrereqExpr(cat.prereq)}</p>}
                  {offeredLabel(cat) && <p class="bi-dpb-muted">Offered: {offeredLabel(cat)}</p>}
                </details>
              )}
              {list.map((o) => {
                const id = offeringId(o);
                const added = addedIds.has(id);
                const fill = o.maxSeats > 0 ? pct(o.enrolled, o.maxSeats) : 0;
                const clash = !added && worksheet.some((w) => coursesConflict(o, w));
                return (
                  <div key={id} class={`bi-dpb-offer${added ? ' is-added' : ''}`}>
                    <div class="bi-dpb-offer-main">
                      <div class="bi-dpb-offer-when">
                        {meetingLabel(o)}
                        {clash && <span class="bi-state bad">Conflicts</span>}
                      </div>
                      <div class="bi-dpb-muted">
                        Seq {o.seq}, {o.room || 'room TBA'}, {o.instructor || 'Staff'}
                      </div>
                      <div class="bi-dpb-seats">
                        <div class={`bi-dpb-seatbar${o.isFull ? ' is-full' : fill >= 85 ? ' is-tight' : ''}`}>
                          <span style={{ width: `${fill}%` }} />
                        </div>
                        <span class={o.isFull ? 'is-danger' : 'bi-dpb-muted'}>
                          {o.isFull ? 'Full' : `${o.openSeats} open`}, {o.enrolled} of {o.maxSeats}
                          {o.petitions > 0 ? `, ${plural(o.petitions, 'petition')}` : ''}
                        </span>
                      </div>
                      {o.notes.length > 0 && (
                        <ul class="bi-dpb-notes">
                          {o.notes.map((n) => (
                            <li key={n}>{n}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <button
                      type="button"
                      class={`bi-btn bi-btn-sm${added ? ' bi-btn-primary' : ''}`}
                      aria-pressed={added}
                      onClick={() => onToggle(o, cs.page?.semesterLabel || '')}
                    >
                      {added ? 'Added' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
        {groups.length > limit && (
          <button type="button" class="bi-btn bi-btn-sm bi-dpb-more" onClick={() => setLimit(limit + FINDER_PAGE_SIZE)}>
            Show {Math.min(FINDER_PAGE_SIZE, groups.length - limit)} more courses
          </button>
        )}
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Tab 3: Changes and export                                           */
/* ------------------------------------------------------------------ */

function SandboxTab({
  bundles,
  perPlan,
  sandboxes,
  worksheetOwner,
  showStock,
  onToggleStock,
  onReset,
}: {
  bundles: PlanBundle[];
  perPlan: Map<string, RoadmapCourse[]>;
  sandboxes: Record<string, DegreePlanSandboxState>;
  worksheetOwner: string;
  showStock: boolean;
  onToggleStock: () => void;
  onReset: () => void;
}) {
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');

  const diffs = bundles.map((b) => {
    const list = perPlan.get(b.key) ?? [];
    return { bundle: b, moved: list.filter((c) => c.isMoved), added: list.filter((c) => c.isCustom) };
  });
  const worksheet = sandboxes[worksheetOwner]?.worksheetOfferings ?? [];
  const worksheetTerm = sandboxes[worksheetOwner]?.worksheetTerm ?? '';
  const hasChanges = diffs.some((d) => d.moved.length || d.added.length) || worksheet.length > 0;

  const summaryText = () => {
    const lines: string[] = [];
    const header = bundles[0]?.detail?.studentHeader;
    lines.push(`Degree plan changes${header ? ` for ${header}` : ''}`);
    lines.push(`Written ${new Date().toLocaleDateString()} in Better INFO. None of this is on my INFO plan yet.`);
    for (const d of diffs) {
      if (!d.moved.length && !d.added.length) continue;
      lines.push('');
      lines.push(`${d.bundle.label} plan: ${d.bundle.summary.degree} ${shortMajor(d.bundle.summary.major)}`.trim());
      for (const c of d.moved) {
        lines.push(`  Move ${c.code} ${c.title}, ${hoursLabel(c.hours)}, from ${c.stockTerm || 'no semester'} to ${c.term || 'no semester'}`);
      }
      for (const c of d.added) {
        lines.push(`  Add ${c.code} ${c.title}, ${hoursLabel(c.hours)}, in ${c.term || 'no semester'}, under ${sectionLabel(c.sections[0] || 'Electives')}`);
      }
    }
    if (worksheet.length) {
      const hrs = worksheet.reduce((n, o) => n + o.credits, 0);
      lines.push('');
      lines.push(`Worksheet${worksheetTerm ? ` for ${worksheetTerm}` : ''}, ${hoursLabel(hrs)}`);
      for (const o of worksheet) {
        lines.push(
          `  ${o.code} seq ${o.seq} ${o.title}, ${meetingLabel(o)}${o.room ? `, ${o.room}` : ''}${o.instructor ? `, ${o.instructor}` : ''}`
            .replace(/\s+/g, ' ')
            .trimEnd()
        );
      }
    }
    return lines.join('\n');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText());
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
    window.setTimeout(() => setCopied('idle'), 2200);
  };

  return (
    <div class="bi-dpb-sandbox">
      <div class="bi-dpb-pane-head">
        <div>
          <h2 class="bi-dpb-h2">Your changes</h2>
          <p class="bi-dpb-pane-sub">Saved in this browser only. Take this list to your advisor, or save semester moves to INFO.</p>
        </div>
        <div class="bi-actions-row bi-no-print">
          <button type="button" class="bi-btn bi-btn-sm bi-btn-primary" onClick={() => void copy()} disabled={!hasChanges}>
            {copied === 'ok' ? 'Copied' : copied === 'fail' ? "Couldn't copy" : 'Copy for my advisor'}
          </button>
          <button type="button" class="bi-btn bi-btn-sm" onClick={() => void onReset()} disabled={!hasChanges}>
            Clear changes
          </button>
          <button type="button" class="bi-btn bi-btn-sm bi-btn-quiet" aria-pressed={showStock} onClick={onToggleStock}>
            {showStock ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      {!hasChanges && (
        <div class="bi-empty">
          <p>No changes yet.</p>
          <p class="bi-small">Move a course to another semester or add one on the Roadmap tab.</p>
        </div>
      )}

      {diffs.map((d) =>
        d.moved.length || d.added.length ? (
          <div key={d.bundle.key} class="bi-card bi-dpb-diff">
            <h3 class="bi-card-title">
              <span>
                {d.bundle.label} plan, {d.bundle.summary.degree} {shortMajor(d.bundle.summary.major)}
              </span>
              <span class="bi-muted">{plural(d.moved.length + d.added.length, 'change')}</span>
            </h3>
            <ul class="bi-dpb-diff-list">
              {d.moved.map((c) => (
                <li key={c.key}>
                  <span class="bi-dpb-diff-kind is-move">Move</span>
                  <span class="bi-dpb-mono">{c.code}</span>
                  <span class="bi-dpb-diff-title">{c.title}</span>
                  <span class="bi-dpb-diff-terms">
                    <s>{c.stockTerm || 'Unplaced'}</s> to <strong>{c.term || 'Unplaced'}</strong>
                  </span>
                </li>
              ))}
              {d.added.map((c) => (
                <li key={c.key}>
                  <span class="bi-dpb-diff-kind is-add">Add</span>
                  <span class="bi-dpb-mono">{c.code}</span>
                  <span class="bi-dpb-diff-title">
                    {c.title}, {hoursLabel(c.hours)}
                  </span>
                  <span class="bi-dpb-diff-terms">
                    <strong>{c.term || 'Unplaced'}</strong>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null
      )}

      {worksheet.length > 0 && (
        <div class="bi-card bi-dpb-diff">
          <h3 class="bi-card-title">
            <span>Worksheet{worksheetTerm ? ` for ${worksheetTerm}` : ''}</span>
            <span class="bi-muted">{hoursLabel(worksheet.reduce((n, o) => n + o.credits, 0))}</span>
          </h3>
          <ul class="bi-dpb-diff-list">
            {worksheet.map((o) => (
              <li key={offeringId(o)}>
                <span class="bi-dpb-diff-kind is-ws">Section</span>
                <span class="bi-dpb-mono">
                  {o.code} seq {o.seq}
                </span>
                <span class="bi-dpb-diff-title">{titleCase(o.title)}</span>
                <span class="bi-dpb-diff-terms">{meetingLabel(o)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showStock && <p class="bi-dpb-stock-note">OBU's page is below.</p>}
    </div>
  );
}
