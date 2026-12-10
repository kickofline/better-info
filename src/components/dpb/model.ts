import {
  getEquivalentCodes,
  lookupCatalogCourse,
  type CatalogCourse,
  type CatalogIndex,
  type CheckKind,
  type CourseCheckIssue,
  type PrereqExpr,
} from '../../lib/catalog';
import { coursesConflict, formatMinutes } from '../../lib/ics';
import { compareTerms } from '../../lib/parsers/degreePlan';
import type {
  ClassSchedOffering,
  CourseStatus,
  DegreePlanDetail,
  DegreePlanSandboxState,
  DegreePlanSummary,
} from '../../lib/parsers/types';
import { sentenceCase } from '../../lib/text';

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

export const COMBINED = '__combined__';
export const TOTAL_HOURS_GOAL = 120;
export const UPPER_HOURS_GOAL = 39;
export const RESIDENCE_HOURS_GOAL = 60;
export const OVERLOAD_HOURS = 18;
export const FULL_TIME_HOURS = 12;
export const CHAPEL_BLOCK = { dayCodes: ['T' as const], startMin: 600, endMin: 650 };

const SECTION_ORDER = [
  'COMMON CORE',
  'FLEXIBLE CORE',
  'EXPERIENTIAL CORE',
  'MAJOR(S)',
  'ADDITIONAL AREA REQUIREMENTS',
  'MINOR(S)',
  'CARL GOODSON HONORS PROGRAM',
  'ELECTIVES',
];

export const STATUS_RANK: Record<CourseStatus, number> = {
  completed: 6,
  transfer: 5,
  in_progress: 4,
  planned: 3,
  unplaced: 2,
  not_required: 1,
};

export const STATUS_LABEL: Record<CourseStatus, string> = {
  completed: 'Completed',
  transfer: 'Transfer',
  in_progress: 'In progress',
  planned: 'Planned',
  unplaced: 'Unplaced',
  not_required: 'Not required',
};

export const STATUS_TONE: Record<CourseStatus, string> = {
  completed: 'ok',
  transfer: 'ok',
  in_progress: 'ink',
  planned: 'plan',
  unplaced: 'warn',
  not_required: '',
};

export const ISSUE_LABEL: Record<CheckKind, string> = {
  prereq: 'Prereq',
  coreq: 'Coreq',
  standing: 'Standing',
  offered: 'Offering',
  duplicate: 'Duplicate',
  advisory: 'Note',
};

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface PlanBundle {
  key: string;
  summary: DegreePlanSummary;
  label: string;
  isDraft: boolean;
  detail: DegreePlanDetail | null;
  error?: string;
}

export interface CourseRef {
  planKey: string;
  id: string;
  custom: boolean;
  stockTerm: string;
}

export interface RoadmapCourse {
  key: string;
  code: string;
  title: string;
  obuTitle: string;
  hours: number;
  status: CourseStatus;
  sections: string[];
  stockTerm: string;
  term: string;
  notes: string[];
  transferSource?: string;
  substitution?: string;
  grade: string;
  courseLevel: string;
  isCustom: boolean;
  isMoved: boolean;
  isEditable: boolean;
  isPlaceholder?: boolean;
  isUpper: boolean;
  refs: CourseRef[];
  planLabels: string[];
  catalog?: CatalogCourse;
}

export interface SectionStat {
  name: string;
  total: number;
  earned: number;
  inProgress: number;
  planned: number;
  unplaced: number;
  courses: RoadmapCourse[];
}

export interface BuildCtx {
  inProgress: Map<string, string>;
  subs: Map<string, string>;
  catalog: CatalogIndex | null;
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export function emptySandbox(): DegreePlanSandboxState {
  return { movedTerms: {}, addedCourses: [], filledSlots: {}, worksheetTerm: '', worksheetOfferings: [], updatedAt: 0 };
}

export function normalizeSandbox(raw: DegreePlanSandboxState | null): DegreePlanSandboxState {
  const base = emptySandbox();
  if (!raw) return base;
  return {
    movedTerms: raw.movedTerms && typeof raw.movedTerms === 'object' ? raw.movedTerms : {},
    addedCourses: Array.isArray(raw.addedCourses) ? raw.addedCourses : [],
    filledSlots: raw.filledSlots && typeof raw.filledSlots === 'object' ? raw.filledSlots : {},
    worksheetTerm: typeof raw.worksheetTerm === 'string' ? raw.worksheetTerm : '',
    worksheetOfferings: Array.isArray(raw.worksheetOfferings) ? raw.worksheetOfferings : [],
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

export function fmtHrs(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function hoursLabel(n: number): string {
  return `${fmtHrs(n)} ${n === 1 ? 'hour' : 'hours'}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function pct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.max(0, Math.min(100, (part / whole) * 100));
}

export function currentTermLabel(now = new Date()): string {
  const m = now.getMonth();
  const y = now.getFullYear();
  if (m <= 4) return `Spring ${y}`;
  if (m <= 6) return `Summer ${y}`;
  return `Fall ${y}`;
}

export function termYear(term: string): number | null {
  const m = term.match(/(\d{4})\s*$/);
  return m ? Number(m[1]) : null;
}

export function isRegularTerm(term: string): boolean {
  return /^(Fall|Spring)\s+\d{4}$/i.test(term.trim());
}

export function isUpperLevel(code: string, jrSrFlag = ''): boolean {
  if (jrSrFlag.trim()) return true;
  const m = code.match(/\s(\d)\d{3}/);
  return m ? Number(m[1]) >= 3 : false;
}

function sectionRank(name: string): number {
  const idx = SECTION_ORDER.indexOf(name.toUpperCase());
  return idx === -1 ? SECTION_ORDER.length - 1 : idx;
}

export function shortMajor(major: string): string {
  return major.replace(/\s*\(.*?\)\s*/g, ' ').trim();
}

export function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(Ii|Iii|Iv)\b/g, (r) => r.toUpperCase())
    .replace(/(?!^)\b(Of|And|In|The|For|To|With)\b/g, (w) => w.toLowerCase());
}

/** "MAJOR(S)" -> "Major(s)", "COMMON CORE" -> "Common core". */
export function sectionLabel(s: string): string {
  return sentenceCase(titleCase(s)).replace(/\(S\)/g, '(s)');
}

/** Catalog title when known, else OBU's abbreviation in sentence case. */
export function courseTitle(catalog: CatalogCourse | undefined, obu: string): string {
  if (catalog?.title) return catalog.title;
  return sentenceCase(titleCase(obu || ''));
}

export function hasRealCode(code: string): boolean {
  return /^[A-Z]{2,5}\s\d{3,4}(\.\d)?$/.test(code);
}

export function offeringId(o: ClassSchedOffering): string {
  return `${o.seq}|${o.code}`;
}

export function isTba(o: { days: string; time: string; startMin: number | null; endMin: number | null }): boolean {
  if (/tba/i.test(o.days) || !o.days.trim()) return true;
  if (o.startMin === null || o.endMin === null) return !o.time.trim() || /^0?0:00\s*-\s*0?0:00$/.test(o.time.trim());
  return o.startMin === 0 && o.endMin === 0;
}

export function meetingLabel(o: { days: string; time: string; startMin: number | null; endMin: number | null }): string {
  if (isTba(o)) return 'TBA';
  if (o.startMin !== null && o.endMin !== null) return `${o.days} ${formatMinutes(o.startMin)}–${formatMinutes(o.endMin)}`;
  return `${o.days} ${o.time}`.trim();
}

export function clashesChapel(o: ClassSchedOffering): boolean {
  return o.dept !== 'CHAP' && coursesConflict(o, CHAPEL_BLOCK);
}

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Full offering pattern: "Fall and Spring", "Spring, even years", "On demand". */
export function offeredLabel(course: CatalogCourse | undefined): string {
  const off = course?.offered;
  if (!off) return course?.offeredText?.replace(/\.$/, '') || '';
  const terms = (off.terms || []).map((t) => (t === 'may' ? 'May term' : cap(t)));
  let label = terms.length > 2 ? `${terms.slice(0, -1).join(', ')}, and ${terms[terms.length - 1]}` : terms.join(' and ');
  if (label && off.years) label += `, ${off.years} years`;
  if (off.on_demand) label = label ? `${label}, or on demand` : 'On demand';
  return label || course?.offeredText?.replace(/\.$/, '') || '';
}

/** Short pattern hint, only when the pattern actually limits where a course fits. */
export function offeredHint(course: CatalogCourse | undefined): string {
  const off = course?.offered;
  if (!off) return '';
  const terms = off.terms || [];
  const everyTerm = terms.includes('fall') && terms.includes('spring');
  if (!off.years && !off.on_demand && (everyTerm || terms.length === 0)) return '';
  return offeredLabel(course);
}

/* ------------------------------------------------------------------ */
/* Roadmap model                                                       */
/* ------------------------------------------------------------------ */

export function buildPlanCourses(bundle: PlanBundle, sandbox: DegreePlanSandboxState, ctx: BuildCtx): RoadmapCourse[] {
  const out: RoadmapCourse[] = [];
  const detail = bundle.detail;
  if (!detail) return out;

  for (const c of detail.courses) {
    let status = c.status;
    if ((status === 'planned' || status === 'unplaced') && ctx.inProgress.has(c.code)) status = 'in_progress';
    const ownTerm = /^unplanned$/i.test(c.term.trim()) ? '' : c.term;
    const stockTerm = ownTerm || (status === 'in_progress' ? ctx.inProgress.get(c.code) || '' : '');
    const isEditable = status === 'planned' || status === 'unplaced';
    const override = isEditable ? sandbox.movedTerms[c.id] : undefined;
    const term = override !== undefined ? override : stockTerm;
    const effStatus: CourseStatus = isEditable ? (term ? 'planned' : 'unplaced') : status;
    const catalog = hasRealCode(c.code) ? lookupCatalogCourse(ctx.catalog, c.code) : undefined;
    const isPlaceholder = !hasRealCode(c.code) && /^\*?\s*select course\s*\*?$/i.test(c.description.trim());
    if (isPlaceholder && sandbox.filledSlots?.[c.id]) continue;
    out.push({
      key: `${bundle.key}::${c.id}`,
      code: isPlaceholder ? 'Choose a course' : c.code,
      title: isPlaceholder ? sectionLabel(c.section) : courseTitle(catalog, c.description),
      obuTitle: c.description,
      hours: c.hours > 0 ? c.hours : catalog?.min ?? c.inferredHours,
      status: effStatus,
      sections: [c.section],
      stockTerm,
      term,
      notes: c.notes,
      transferSource: c.transferSource,
      substitution: ctx.subs.get(c.code),
      grade: c.grade,
      courseLevel: c.courseLevel,
      isCustom: false,
      isMoved: override !== undefined && override !== stockTerm,
      isEditable,
      isPlaceholder,
      isUpper: isUpperLevel(c.code, c.jrSrFlag),
      refs: [{ planKey: bundle.key, id: c.id, custom: false, stockTerm }],
      planLabels: [bundle.label],
      catalog,
    });
  }

  for (const a of sandbox.addedCourses) {
    const catalog = lookupCatalogCourse(ctx.catalog, a.code);
    out.push({
      key: `${bundle.key}::custom::${a.id}`,
      code: a.code,
      title: catalog?.title || a.title,
      obuTitle: a.title,
      hours: a.hours,
      status: a.term ? 'planned' : 'unplaced',
      sections: [a.section || 'ELECTIVES'],
      stockTerm: '',
      term: a.term,
      notes: a.notes ? [a.notes] : [],
      grade: '',
      courseLevel: a.courseLevel,
      isCustom: true,
      isMoved: false,
      isEditable: true,
      isUpper: isUpperLevel(a.code),
      refs: [{ planKey: bundle.key, id: a.id, custom: true, stockTerm: '' }],
      planLabels: [bundle.label],
      catalog,
    });
  }
  return out;
}

export function mergeCombined(lists: RoadmapCourse[][]): RoadmapCourse[] {
  const byCode = new Map<string, RoadmapCourse>();
  const out: RoadmapCourse[] = [];
  for (const list of lists) {
    for (const c of list) {
      const earned = c.status === 'completed' || c.status === 'transfer';
      const mergeKey = c.isCustom
        ? null
        : hasRealCode(c.code)
          ? c.code
          : earned
            ? `${c.code}|${c.title}|${c.transferSource ?? ''}|${c.term}`
            : null;
      if (!mergeKey) {
        out.push({ ...c });
        continue;
      }
      const existing = byCode.get(mergeKey);
      if (!existing) {
        const copy = { ...c, sections: [...c.sections], refs: [...c.refs], planLabels: [...c.planLabels], notes: [...c.notes] };
        byCode.set(mergeKey, copy);
        out.push(copy);
        continue;
      }
      if (STATUS_RANK[c.status] > STATUS_RANK[existing.status]) {
        existing.status = c.status;
        existing.term = c.term;
        existing.stockTerm = c.stockTerm;
        existing.grade = c.grade;
        existing.transferSource = c.transferSource ?? existing.transferSource;
        existing.isEditable = c.isEditable;
        existing.isMoved = c.isMoved;
      } else if (existing.isEditable && c.isEditable && !existing.term && c.term) {
        existing.term = c.term;
        existing.status = c.status;
      }
      for (const s of c.sections) if (!existing.sections.includes(s)) existing.sections.push(s);
      for (const l of c.planLabels) if (!existing.planLabels.includes(l)) existing.planLabels.push(l);
      for (const n of c.notes) if (!existing.notes.includes(n)) existing.notes.push(n);
      existing.refs.push(...c.refs);
      existing.substitution = existing.substitution ?? c.substitution;
      existing.isMoved = existing.isMoved || c.isMoved;
    }
  }
  return out;
}

export const TRANSFER_COL = '__transfer__';

export function isTransferBucketCourse(c: RoadmapCourse): boolean {
  if (c.status === 'transfer') return true;
  if (c.status === 'completed' && (c.grade.trim().toUpperCase() === 'CR' || Boolean(c.transferSource))) return true;
  return false;
}

export function buildTermColumns(courses: RoadmapCourse[], grad: string, current: string): string[] {
  const set = new Set<string>();
  for (const c of courses) {
    if (c.term && !isTransferBucketCourse(c)) set.add(c.term);
  }
  const placed = Array.from(set);
  const years = [termYear(current), termYear(grad), ...placed.map(termYear)].filter((y): y is number => y !== null);
  const maxYear = years.length ? Math.max(...years) : new Date().getFullYear() + 3;
  const lastPlaced = placed.sort(compareTerms)[placed.length - 1] || current;
  const limit = grad && compareTerms(grad, lastPlaced) > 0 ? grad : lastPlaced;
  const curYear = termYear(current) ?? new Date().getFullYear();
  for (let y = curYear; y <= maxYear; y++) {
    for (const season of ['Spring', 'Fall']) {
      const t = `${season} ${y}`;
      if (compareTerms(t, current) >= 0 && compareTerms(t, limit) <= 0) set.add(t);
    }
  }
  return Array.from(set).sort(compareTerms);
}

export function buildTermOptions(columns: string[], current: string): string[] {
  const set = new Set(columns.filter((t) => compareTerms(t, current) >= 0));
  const years = columns.map(termYear).filter((y): y is number => y !== null);
  const curYear = termYear(current) ?? new Date().getFullYear();
  const maxYear = Math.max(curYear + 1, ...years) + 1;
  for (let y = curYear; y <= maxYear; y++) {
    for (const season of ['Spring', 'Summer', 'Fall']) {
      const t = `${season} ${y}`;
      if (compareTerms(t, current) >= 0) set.add(t);
    }
  }
  return Array.from(set).sort(compareTerms);
}

export function computeSectionStats(courses: RoadmapCourse[], order: string[]): SectionStat[] {
  const map = new Map<string, SectionStat>();
  const ensure = (name: string) => {
    let s = map.get(name);
    if (!s) {
      s = { name, total: 0, earned: 0, inProgress: 0, planned: 0, unplaced: 0, courses: [] };
      map.set(name, s);
    }
    return s;
  };
  for (const name of order) ensure(name);
  for (const c of courses) {
    for (const sec of c.sections) {
      const s = ensure(sec);
      s.courses.push(c);
      if (c.status === 'not_required') continue;
      s.total += c.hours;
      if (c.status === 'completed' || c.status === 'transfer') s.earned += c.hours;
      else if (c.status === 'in_progress') s.inProgress += c.hours;
      else if (c.status === 'planned') s.planned += c.hours;
      else s.unplaced += c.hours;
    }
  }
  return Array.from(map.values())
    .filter((s) => s.courses.length > 0)
    .sort((a, b) => {
      const ra = sectionRank(a.name);
      const rb = sectionRank(b.name);
      if (ra !== rb) return ra - rb;
      return order.indexOf(a.name) - order.indexOf(b.name);
    });
}

export function milestone(courses: RoadmapCourse[], filter: (c: RoadmapCourse) => boolean) {
  let earned = 0;
  let inProgress = 0;
  let planned = 0;
  for (const c of courses) {
    if (c.status === 'not_required' || !filter(c)) continue;
    if (c.status === 'completed' || c.status === 'transfer') earned += c.hours;
    else if (c.status === 'in_progress') inProgress += c.hours;
    else if (c.status === 'planned') planned += c.hours;
  }
  return { earned, inProgress, planned };
}

/* ------------------------------------------------------------------ */
/* Prerequisite detail for the inspector                               */
/* ------------------------------------------------------------------ */

export function prereqLeaves(expr: PrereqExpr | undefined, out: string[] = []): string[] {
  if (!expr) return out;
  if (typeof expr === 'string') {
    if (!out.includes(expr)) out.push(expr);
    return out;
  }
  for (const e of 'all' in expr ? expr.all : expr.any) prereqLeaves(e, out);
  return out;
}

export type LeafState = 'done' | 'before' | 'same' | 'late' | 'missing';

export interface LeafStatus {
  code: string;
  state: LeafState;
  term: string;
}

/**
 * Where each prerequisite code sits relative to `targetTerm`. `same` counts as satisfied
 * for corequisites only; the caller decides.
 */
export function leafStatuses(
  index: CatalogIndex | null,
  codes: string[],
  courses: RoadmapCourse[],
  targetTerm: string
): LeafStatus[] {
  return codes.map((code) => {
    const equiv = index ? getEquivalentCodes(index, code) : new Set([code]);
    const matches = courses.filter((c) => c.status !== 'not_required' && equiv.has(c.code));
    if (matches.some((c) => c.status === 'completed' || c.status === 'transfer')) {
      return { code, state: 'done', term: '' };
    }
    if (!matches.length) return { code, state: 'missing', term: '' };
    const placed = matches.filter((c) => c.term).sort((a, b) => compareTerms(a.term, b.term));
    const first = placed[0];
    if (!first) return { code, state: 'late', term: '' };
    if (!targetTerm) return { code, state: 'before', term: first.term };
    const cmp = compareTerms(first.term, targetTerm);
    return { code, state: cmp < 0 ? 'before' : cmp === 0 ? 'same' : 'late', term: first.term };
  });
}

export function issuesSummary(issues: CourseCheckIssue[]): string {
  return issues.map((i) => ISSUE_LABEL[i.kind]).join(', ');
}
