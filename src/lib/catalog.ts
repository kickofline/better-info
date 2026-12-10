import { compareTerms } from './parsers/degreePlan';
import type { CourseStatus } from './parsers/types';

export type PrereqExpr = string | { all: PrereqExpr[] } | { any: PrereqExpr[] };

export interface CatalogOffered {
  terms?: string[];
  years?: 'odd' | 'even';
  on_demand?: boolean;
}

export interface CatalogCourse {
  code: string;
  title: string;
  min?: number;
  max?: number;
  subj: string;
  subjName?: string;
  level?: number;
  desc?: string;
  prereqText?: string;
  prereq?: PrereqExpr;
  standing?: 'sophomore' | 'junior' | 'senior';
  prereqOther?: string[];
  coreqText?: string;
  coreq?: PrereqExpr;
  offeredText?: string;
  offered?: CatalogOffered;
  rep?: boolean;
  xlist?: string[];
}

export interface CatalogProgram {
  id: string;
  kind: 'major' | 'minor' | 'core' | string;
  name: string;
  degree?: string;
  emphasis?: string;
  dept?: string;
  hours?: number;
  reqMinor?: boolean;
  notes?: string[];
  requirements?: unknown[];
}

export interface CatalogRules {
  total_hours?: number;
  junior_senior_hours?: number;
  residence_hours?: number;
  major_c_or_better_hours?: number;
  chapel_credits?: number;
  full_time_hours?: number;
  max_hours_per_semester?: number;
  classification?: {
    sophomore?: number;
    junior?: number;
    senior?: number;
  };
  min_gpa?: number;
}

export interface CatalogBundle {
  catalogYear: string;
  rules: CatalogRules;
  courses: CatalogCourse[];
  programs: CatalogProgram[];
}

export interface CatalogIndex {
  catalogYear: string;
  rules: CatalogRules;
  courses: CatalogCourse[];
  programs: CatalogProgram[];
  byCode: Map<string, CatalogCourse>;
  byProgramId: Map<string, CatalogProgram>;
  equivalents: Map<string, Set<string>>;
  subjects: Array<{ code: string; name: string }>;
}

export type CheckSeverity = 'warn' | 'info';
export type CheckKind = 'prereq' | 'coreq' | 'standing' | 'offered' | 'duplicate' | 'advisory';

export interface CourseCheckIssue {
  severity: CheckSeverity;
  kind: CheckKind;
  message: string;
}

export interface PlanPlacementInput {
  key: string;
  code: string;
  term: string;
  hours: number;
  status: CourseStatus;
}

const SUPPORTED_YEARS = ['2026-27', '2025-26'] as const;
const DEFAULT_YEAR = '2026-27';

const catalogCache = new Map<string, Promise<CatalogIndex>>();

export function normalizeCourseCode(raw: string): string {
  const cleaned = (raw || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const m = cleaned.match(/^([A-Z]{2,5})\s*(\d{3,4}(?:\.5|[A-Z])?)(?:\.0)?$/);
  return m ? `${m[1]} ${m[2]}` : cleaned;
}

export function normalizeCatalogYear(raw?: string): string {
  const text = (raw || '').trim();
  if (SUPPORTED_YEARS.includes(text as (typeof SUPPORTED_YEARS)[number])) return text;
  const compact = text.replace(/[^0-9]/g, '');
  if (compact === '202526') return '2025-26';
  if (compact === '202627') return '2026-27';
  const m = text.match(/(\d{4})\D+(\d{2,4})/);
  if (m) {
    const candidate = `${m[1]}-${m[2].slice(-2)}`;
    if (SUPPORTED_YEARS.includes(candidate as (typeof SUPPORTED_YEARS)[number])) return candidate;
  }
  return DEFAULT_YEAR;
}

export function indexCatalogBundle(bundle: CatalogBundle): CatalogIndex {
  const byCode = new Map<string, CatalogCourse>();
  const byProgramId = new Map<string, CatalogProgram>();
  const subjMap = new Map<string, string>();
  const groups = new Map<string, Set<string>>();

  for (const c of bundle.courses || []) {
    const code = normalizeCourseCode(c.code);
    byCode.set(code, c);
    if (c.subj && !subjMap.has(c.subj)) {
      subjMap.set(c.subj, c.subjName || c.subj);
    }
    if (c.xlist && c.xlist.length > 0) {
      let merged = groups.get(code) ?? new Set([code]);
      for (const otherRaw of c.xlist) {
        const other = normalizeCourseCode(otherRaw);
        const existing = groups.get(other);
        if (existing) {
          for (const item of existing) merged.add(item);
        } else {
          merged.add(other);
        }
      }
      for (const item of merged) {
        groups.set(item, merged);
      }
    }
  }

  for (const p of bundle.programs || []) {
    byProgramId.set(p.id, p);
  }

  const subjects = Array.from(subjMap.entries())
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.code.localeCompare(b.code));

  return {
    catalogYear: bundle.catalogYear || DEFAULT_YEAR,
    rules: bundle.rules || {},
    courses: bundle.courses || [],
    programs: bundle.programs || [],
    byCode,
    byProgramId,
    equivalents: groups,
    subjects,
  };
}

function resolveCatalogAssetUrl(year: string): string {
  const rel = `data/catalog-${year}.json`;
  const g = globalThis as unknown as {
    chrome?: { runtime?: { getURL?: (p: string) => string } };
    browser?: { runtime?: { getURL?: (p: string) => string } };
  };
  const getURL = g.chrome?.runtime?.getURL ?? g.browser?.runtime?.getURL;
  if (typeof getURL === 'function') {
    try {
      return getURL(rel);
    } catch {
      // Fallback for non-extension harnesses
    }
  }
  return `/${rel}`;
}

async function fetchCatalogViaExtension(year: string): Promise<CatalogBundle | null> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return null;
  try {
    const resp = await new Promise<{ ok?: boolean; bundle?: CatalogBundle; error?: string } | undefined>(
      (resolve, reject) => {
        try {
          chrome.runtime.sendMessage({ type: 'bi:getCatalog', year }, (reply) => {
            const lastErr = chrome.runtime?.lastError;
            if (lastErr) reject(new Error(lastErr.message));
            else resolve(reply as { ok?: boolean; bundle?: CatalogBundle; error?: string } | undefined);
          });
        } catch (err) {
          reject(err);
        }
      }
    );
    if (resp?.ok && resp.bundle) return resp.bundle;
  } catch {
    // Fall through to direct fetch
  }
  return null;
}

export function loadCatalog(rawYear?: string): Promise<CatalogIndex> {
  const year = normalizeCatalogYear(rawYear);
  const cached = catalogCache.get(year);
  if (cached) return cached;

  const task = (async () => {
    const fromBg = await fetchCatalogViaExtension(year);
    if (fromBg) return indexCatalogBundle(fromBg);

    const url = resolveCatalogAssetUrl(year);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading catalog ${year}`);
    }
    const bundle = (await res.json()) as CatalogBundle;
    return indexCatalogBundle(bundle);
  })();

  task.catch(() => {
    catalogCache.delete(year);
  });
  catalogCache.set(year, task);
  return task;
}

export function lookupCatalogCourse(index: CatalogIndex | null, code: string): CatalogCourse | undefined {
  if (!index || !code) return undefined;
  return index.byCode.get(normalizeCourseCode(code));
}

export function getEquivalentCodes(index: CatalogIndex, code: string): Set<string> {
  const norm = normalizeCourseCode(code);
  return index.equivalents.get(norm) ?? new Set([norm]);
}

export function formatPrereqExpr(expr: PrereqExpr, top = true): string {
  if (typeof expr === 'string') return expr;
  if ('all' in expr) {
    const text = expr.all.map((e) => formatPrereqExpr(e, false)).join(' and ');
    return top ? text : `(${text})`;
  }
  const text = expr.any.map((e) => formatPrereqExpr(e, false)).join(' or ');
  return top ? text : `(${text})`;
}

function collectExprCodes(expr: PrereqExpr | undefined, out = new Set<string>()): Set<string> {
  if (!expr) return out;
  if (typeof expr === 'string') {
    out.add(normalizeCourseCode(expr));
    return out;
  }
  const items = 'all' in expr ? expr.all : expr.any;
  for (const item of items) collectExprCodes(item, out);
  return out;
}

export function evaluatePrereqExpr(expr: PrereqExpr, have: Set<string>, index: CatalogIndex): boolean {
  if (typeof expr === 'string') {
    const equiv = getEquivalentCodes(index, expr);
    for (const c of equiv) {
      if (have.has(c)) return true;
    }
    return false;
  }
  if ('all' in expr) {
    return expr.all.every((item) => evaluatePrereqExpr(item, have, index));
  }
  return expr.any.some((item) => evaluatePrereqExpr(item, have, index));
}

function parseTermSeasonYear(term: string): { season: string; year: number } | null {
  const m = (term || '').trim().match(/^(Winter|Spring|May(?:\s+Term)?|Summer|Fall)\s+(\d{4})$/i);
  if (!m) return null;
  const rawSeason = m[1].toLowerCase();
  const season = rawSeason.startsWith('may') ? 'may' : rawSeason;
  return { season, year: Number(m[2]) };
}

export function formatOfferedPattern(course: CatalogCourse | undefined): string {
  if (!course) return '';
  const off = course.offered;
  if (!off) return course.offeredText?.replace(/\.$/, '') || '';
  const terms = (off.terms || []).map((t) =>
    t === 'may' ? 'May' : t.charAt(0).toUpperCase() + t.slice(1)
  );
  let label = terms.join(' & ');
  if (terms.length > 0 && off.years) {
    label += `, ${off.years} years`;
  }
  if (off.on_demand) {
    label = label ? `${label} (or on demand)` : 'On demand';
  }
  return label || course.offeredText?.replace(/\.$/, '') || '';
}

export function checkOfferedInTerm(course: CatalogCourse, termLabel: string): CourseCheckIssue | null {
  const off = course.offered;
  if (!off) return null;
  const parsed = parseTermSeasonYear(termLabel);
  if (!parsed) return null;

  const terms = off.terms || [];
  const pattern = course.offeredText?.replace(/\.$/, '') || terms.join(', ');

  if (terms.length > 0 && !terms.includes(parsed.season)) {
    if (off.on_demand) {
      return {
        severity: 'info',
        kind: 'offered',
        message: `Catalog lists "${pattern}"; ${parsed.season} would be on demand.`,
      };
    }
    return {
      severity: 'warn',
      kind: 'offered',
      message: `Catalog lists this course for ${terms.join(', ')} only ("${pattern}").`,
    };
  }

  if (terms.length > 0 && off.years) {
    const isOdd = parsed.year % 2 === 1;
    const expectsOdd = off.years === 'odd';
    if (isOdd !== expectsOdd) {
      return {
        severity: 'warn',
        kind: 'offered',
        message: `Catalog lists this course in ${off.years}-numbered years only ("${pattern}").`,
      };
    }
  }

  if (terms.length === 0 && off.on_demand) {
    return {
      severity: 'info',
      kind: 'offered',
      message: 'Catalog lists this course as offered on demand. Check with the department.',
    };
  }

  return null;
}

/**
 * Runs deterministic checks (prerequisites, corequisites, standing, offering
 * pattern, duplicates) across all placements in a degree plan.
 *
 * Returns a map from placement `key` -> list of issues.
 */
export function checkPlanPlacements(
  index: CatalogIndex,
  placements: PlanPlacementInput[]
): Map<string, CourseCheckIssue[]> {
  const result = new Map<string, CourseCheckIssue[]>();
  const addIssue = (key: string, issue: CourseCheckIssue) => {
    const list = result.get(key) ?? [];
    list.push(issue);
    result.set(key, list);
  };

  const classification = {
    sophomore: index.rules.classification?.sophomore ?? 29,
    junior: index.rules.classification?.junior ?? 59,
    senior: index.rules.classification?.senior ?? 89,
  };

  // Active placements that actually count toward progress/prereqs
  const counting = placements.filter((p) => p.status !== 'not_required');

  // Group placed courses by normalized term order; completed/transfer without a parseable term
  // count as already earned before any future term.
  const placedTerms = Array.from(
    new Set(counting.map((p) => p.term).filter((t) => Boolean(parseTermSeasonYear(t))))
  ).sort(compareTerms);

  const termRank = new Map<string, number>();
  placedTerms.forEach((t, idx) => termRank.set(t, idx));

  const getRank = (p: PlanPlacementInput): number => {
    if (p.term && termRank.has(p.term)) return termRank.get(p.term)!;
    if (p.status === 'completed' || p.status === 'transfer') return -1;
    return Number.POSITIVE_INFINITY; // unplaced
  };

  // Pre-build cumulative completed/planned sets and hours by rank
  const completedNoTermCodes = new Set<string>();
  const completedNoTermPlacements: PlanPlacementInput[] = [];

  for (const p of counting) {
    if (getRank(p) === -1) {
      for (const eq of getEquivalentCodes(index, p.code)) completedNoTermCodes.add(eq);
      completedNoTermPlacements.push(p);
    }
  }

  const codesBeforeRank = (targetRank: number): Set<string> => {
    const set = new Set<string>(completedNoTermCodes);
    for (const p of counting) {
      const r = getRank(p);
      if (r >= 0 && r < targetRank) {
        for (const eq of getEquivalentCodes(index, p.code)) set.add(eq);
      }
    }
    return set;
  };

  const codesThroughRank = (targetRank: number): Set<string> => {
    const set = new Set<string>(completedNoTermCodes);
    for (const p of counting) {
      const r = getRank(p);
      if (r >= 0 && r <= targetRank) {
        for (const eq of getEquivalentCodes(index, p.code)) set.add(eq);
      }
    }
    return set;
  };

  const hoursBeforeRank = (targetRank: number): number => {
    const seenGroups = new Set<string>();
    let total = 0;
    const accumulate = (p: PlanPlacementInput) => {
      const course = lookupCatalogCourse(index, p.code);
      const norm = normalizeCourseCode(p.code);
      const groupKey = course?.rep ? `${norm}#${p.key}` : Array.from(getEquivalentCodes(index, norm)).sort().join('|');
      if (!seenGroups.has(groupKey)) {
        seenGroups.add(groupKey);
        total += p.hours;
      }
    };
    for (const p of completedNoTermPlacements) accumulate(p);
    for (const p of counting) {
      const r = getRank(p);
      if (r >= 0 && r < targetRank) accumulate(p);
    }
    return total;
  };

  // Duplicate detection in chronological order
  const firstSeenByGroup = new Map<string, PlanPlacementInput>();
  const sortedForDup = [...counting].sort((a, b) => getRank(a) - getRank(b));
  for (const p of sortedForDup) {
    const course = lookupCatalogCourse(index, p.code);
    if (course?.rep) continue;
    const norm = normalizeCourseCode(p.code);
    const groupKey = Array.from(getEquivalentCodes(index, norm)).sort().join('|');
    const prev = firstSeenByGroup.get(groupKey);
    if (prev && prev.key !== p.key) {
      const where = prev.term ? prev.term : 'earlier in your plan';
      addIssue(p.key, {
        severity: 'warn',
        kind: 'duplicate',
        message: `Also listed in ${where}; repeating this course does not add graduation hours.`,
      });
    } else {
      firstSeenByGroup.set(groupKey, p);
    }
  }

  // Per-placement checks for non-completed courses
  for (const p of counting) {
    if (p.status === 'completed' || p.status === 'transfer') continue;
    const course = lookupCatalogCourse(index, p.code);
    if (!course) continue;

    const rank = getRank(p);
    const isPlaced = Number.isFinite(rank);

    // 1. Offering pattern check (only when placed in a real term)
    if (isPlaced && p.term) {
      const offeredIssue = checkOfferedInTerm(course, p.term);
      if (offeredIssue) addIssue(p.key, offeredIssue);
    }

    // 2. Prerequisite check (codes also explicitly listed as corequisites may be taken concurrently)
    if (course.prereq) {
      const priorCodes = isPlaced ? codesBeforeRank(rank) : codesThroughRank(placedTerms.length);
      if (isPlaced && course.coreq) {
        const throughCodes = codesThroughRank(rank);
        for (const coreqCode of collectExprCodes(course.coreq)) {
          for (const eq of getEquivalentCodes(index, coreqCode)) {
            if (throughCodes.has(eq)) priorCodes.add(eq);
          }
        }
      }
      if (!evaluatePrereqExpr(course.prereq, priorCodes, index)) {
        const readable = formatPrereqExpr(course.prereq);
        addIssue(p.key, {
          severity: 'warn',
          kind: 'prereq',
          message: isPlaced
            ? `Prerequisite not placed in an earlier term: ${readable}.`
            : `Requires ${readable}.`,
        });
      }
    }

    // 3. Corequisite check
    if (course.coreq) {
      const throughCodes = isPlaced ? codesThroughRank(rank) : codesThroughRank(placedTerms.length);
      if (!evaluatePrereqExpr(course.coreq, throughCodes, index)) {
        const readable = formatPrereqExpr(course.coreq);
        addIssue(p.key, {
          severity: 'warn',
          kind: 'coreq',
          message: `Corequisite not in the same or earlier term: ${readable}.`,
        });
      }
    }

    // 4. Class standing check (when placed in a term)
    if (isPlaced && course.standing) {
      const needed = classification[course.standing];
      const earnedBefore = hoursBeforeRank(rank);
      if (earnedBefore < needed) {
        addIssue(p.key, {
          severity: 'info',
          kind: 'standing',
          message: `Requires ${course.standing} standing (${needed} hrs); plan has ${Math.round(earnedBefore * 10) / 10} hrs before ${p.term}.`,
        });
      }
    }
  }

  return result;
}

export function searchCatalogCourses(
  index: CatalogIndex,
  query: string,
  opts: { subject?: string; limit?: number } = {}
): CatalogCourse[] {
  const q = (query || '').trim().toLowerCase();
  const subj = (opts.subject || '').trim().toUpperCase();
  const limit = opts.limit ?? 40;

  const exact: CatalogCourse[] = [];
  const prefix: CatalogCourse[] = [];
  const rest: CatalogCourse[] = [];

  for (const c of index.courses) {
    if (subj && c.subj !== subj) continue;
    if (!q) {
      prefix.push(c);
      if (prefix.length >= limit) break;
      continue;
    }
    const codeLower = c.code.toLowerCase();
    const codeCompact = codeLower.replace(/\s+/g, '');
    const qCompact = q.replace(/\s+/g, '');
    const titleLower = c.title.toLowerCase();
    const descLower = (c.desc || '').toLowerCase();

    if (codeLower === q || codeCompact === qCompact) {
      exact.push(c);
    } else if (codeLower.startsWith(q) || codeCompact.startsWith(qCompact) || titleLower.startsWith(q)) {
      prefix.push(c);
    } else if (codeLower.includes(q) || titleLower.includes(q) || descLower.includes(q)) {
      rest.push(c);
    }
  }

  return [...exact, ...prefix, ...rest].slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* Catalog-aware Auto-populate                                         */
/* ------------------------------------------------------------------ */

export interface AutoPopulateOptions {
  /** Target credit hours per Fall/Spring semester (default 16). */
  targetHours?: number;
  /** Hard credit cap per semester unless a single course exceeds it (default 17). */
  maxHours?: number;
  /** Earliest future semester eligible for placement (e.g. "Spring 2027"). */
  startTerm?: string;
}

export interface AutoPopulateResult {
  /** Map from placement.key -> assigned term label (e.g. "Fall 2027"). */
  assignments: Map<string, string>;
  placedCount: number;
  skippedPlaceholders: number;
  remainingKeys: string[];
  usedTerms: string[];
}

function isRealCourseCode(code: string): boolean {
  return /^[A-Z]{2,5}\s+\d{3,4}(?:\.5|[A-Z])?$/.test(normalizeCourseCode(code));
}

function nextFallSpringTerm(term: string): string {
  const parsed = parseTermSeasonYear(term);
  if (!parsed) return 'Fall 2027';
  if (parsed.season === 'fall') return `Spring ${parsed.year + 1}`;
  return `Fall ${parsed.year}`;
}

function courseLevelNum(code: string, course?: CatalogCourse): number {
  if (course?.level) return course.level;
  const m = normalizeCourseCode(code).match(/\s(\d)\d{2,3}/);
  return m ? Number(m[1]) * 1000 : 2000;
}

function offeringScarcity(course?: CatalogCourse): number {
  const off = course?.offered;
  if (!off) return 0;
  const terms = off.terms || [];
  if (terms.length > 0 && off.years) return 3; // odd/even year only — hardest to schedule!
  if (terms.length === 1) return 2; // Fall-only or Spring-only
  if (terms.length === 0 && off.on_demand) return 1;
  return 0;
}

/**
 * Deterministically places unplaced courses into future Fall/Spring semesters
 * while honoring catalog prerequisites, corequisites, odd/even offering cycles,
 * class standing thresholds, and credit-hour load targets.
 *
 * Placeholder slots (e.g. `*Select Course*`) are left unplaced.
 */
export function autoPopulatePlan(
  index: CatalogIndex | null,
  placements: PlanPlacementInput[],
  candidateTerms: string[],
  opts: AutoPopulateOptions = {}
): AutoPopulateResult {
  const targetHours = opts.targetHours ?? 16;
  const maxHours = Math.max(targetHours, opts.maxHours ?? 17);
  const classification = {
    sophomore: index?.rules.classification?.sophomore ?? 29,
    junior: index?.rules.classification?.junior ?? 59,
    senior: index?.rules.classification?.senior ?? 89,
  };

  const active = placements.filter((p) => p.status !== 'not_required');
  const unplacedAll = active.filter((p) => p.status === 'unplaced' && !p.term);
  const unplacedReal = unplacedAll.filter((p) => isRealCourseCode(p.code));
  const skippedPlaceholders = unplacedAll.length - unplacedReal.length;

  const assignments = new Map<string, string>();
  if (unplacedReal.length === 0) {
    return {
      assignments,
      placedCount: 0,
      skippedPlaceholders,
      remainingKeys: [],
      usedTerms: [],
    };
  }

  // Build ordered Fall/Spring candidate terms starting at opts.startTerm (if given)
  const regularCandidates = Array.from(
    new Set(
      candidateTerms.filter((t) => {
        const p = parseTermSeasonYear(t);
        if (!p || (p.season !== 'fall' && p.season !== 'spring')) return false;
        if (opts.startTerm && compareTerms(t, opts.startTerm) < 0) return false;
        return true;
      })
    )
  ).sort(compareTerms);

  const terms: string[] = [...regularCandidates];
  if (terms.length === 0) {
    terms.push(opts.startTerm || 'Fall 2027');
  }
  // Ensure enough future semesters exist even for a 4-year undeclared draft (up to 10 Fall/Spring terms)
  while (terms.length < 10) {
    terms.push(nextFallSpringTerm(terms[terms.length - 1]));
  }

  const equivOf = (code: string): Set<string> =>
    index ? getEquivalentCodes(index, code) : new Set([normalizeCourseCode(code)]);

  // Seed placed courses by term (completed/transfer without a parseable term count as prior to all future terms)
  const placedBeforeStart = new Set<string>();
  const placedByTerm = new Map<string, PlanPlacementInput[]>();
  const allPlanCodes = new Set<string>();

  for (const p of active) {
    for (const eq of equivOf(p.code)) allPlanCodes.add(eq);
    if (p.status === 'unplaced' && !p.term) continue;
    if (p.term && parseTermSeasonYear(p.term)) {
      const list = placedByTerm.get(p.term) ?? [];
      list.push(p);
      placedByTerm.set(p.term, list);
    } else if (p.status === 'completed' || p.status === 'transfer') {
      for (const eq of equivOf(p.code)) placedBeforeStart.add(eq);
    }
  }

  // Compute downstream unlock count: how many unplaced courses depend on this course?
  const unlockCount = new Map<string, number>();
  if (index) {
    for (const p of unplacedReal) {
      const c = lookupCatalogCourse(index, p.code);
      if (!c) continue;
      const deps = new Set<string>([...collectExprCodes(c.prereq), ...collectExprCodes(c.coreq)]);
      for (const dep of deps) {
        for (const eq of equivOf(dep)) {
          unlockCount.set(eq, (unlockCount.get(eq) ?? 0) + 1);
        }
      }
    }
  }

  const priorityScore = (p: PlanPlacementInput): [number, number, number, string] => {
    const norm = normalizeCourseCode(p.code);
    const c = index ? lookupCatalogCourse(index, norm) : undefined;
    const unlocks = unlockCount.get(norm) ?? 0;
    const scarcity = offeringScarcity(c);
    const level = courseLevelNum(norm, c);
    return [-unlocks, -scarcity, level, norm];
  };

  const comparePriority = (a: PlanPlacementInput, b: PlanPlacementInput): number => {
    const pa = priorityScore(a);
    const pb = priorityScore(b);
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return (pa[i] as number) - (pb[i] as number);
    }
    return (pa[3] as string).localeCompare(pb[3] as string);
  };

  const getCodesBeforeTerm = (term: string): Set<string> => {
    const set = new Set<string>(placedBeforeStart);
    for (const [t, list] of placedByTerm.entries()) {
      if (compareTerms(t, term) < 0) {
        for (const item of list) {
          for (const eq of equivOf(item.code)) set.add(eq);
        }
      }
    }
    return set;
  };

  const getHoursBeforeTerm = (term: string): number => {
    const seen = new Set<string>();
    let total = 0;
    const add = (item: PlanPlacementInput) => {
      const norm = normalizeCourseCode(item.code);
      const c = index ? lookupCatalogCourse(index, norm) : undefined;
      const gKey = c?.rep ? `${norm}#${item.key}` : Array.from(equivOf(norm)).sort().join('|');
      if (!seen.has(gKey)) {
        seen.add(gKey);
        total += item.hours;
      }
    };
    for (const item of active) {
      if ((item.status === 'completed' || item.status === 'transfer') && (!item.term || !parseTermSeasonYear(item.term))) {
        add(item);
      }
    }
    for (const [t, list] of placedByTerm.entries()) {
      if (compareTerms(t, term) < 0) {
        for (const item of list) add(item);
      }
    }
    return total;
  };

  const getTermHours = (term: string): number =>
    (placedByTerm.get(term) ?? []).reduce((sum, item) => sum + item.hours, 0);

  const getCodesInTerm = (term: string): Set<string> => {
    const set = new Set<string>();
    for (const item of placedByTerm.get(term) ?? []) {
      for (const eq of equivOf(item.code)) set.add(eq);
    }
    return set;
  };

  const remaining = new Map<string, PlanPlacementInput>();
  for (const p of unplacedReal) remaining.set(p.key, p);

  const canPlace = (
    p: PlanPlacementInput,
    term: string,
    mode: 'strict' | 'relax_standing' | 'relax_external_prereq'
  ): boolean => {
    const hrs = p.hours || 3;
    const currentHrs = getTermHours(term);
    if (currentHrs > 0 && currentHrs + hrs > maxHours) return false;
    if (currentHrs === 0 && hrs > maxHours) {
      // Allow oversized single course (e.g. 12-hour internship) in an empty term
    }
    if (!index) return true;
    const c = lookupCatalogCourse(index, p.code);
    if (!c) return true;

    // Offering check (never place in a disallowed season or wrong odd/even year!)
    const offeredIssue = checkOfferedInTerm(c, term);
    if (offeredIssue && offeredIssue.severity === 'warn') return false;

    const priorCodes = getCodesBeforeTerm(term);
    const inTermCodes = getCodesInTerm(term);
    const throughCodes = new Set<string>([...priorCodes, ...inTermCodes]);

    // Prerequisite check
    if (c.prereq) {
      const effectivePrior = new Set<string>(priorCodes);
      if (c.coreq) {
        for (const cc of collectExprCodes(c.coreq)) {
          for (const eq of equivOf(cc)) {
            if (throughCodes.has(eq)) effectivePrior.add(eq);
          }
        }
      }
      if (!evaluatePrereqExpr(c.prereq, effectivePrior, index)) {
        if (mode !== 'relax_external_prereq') return false;
        // In fallback mode, only relax prereqs that aren't anywhere on the plan at all
        const withExternal = new Set<string>(effectivePrior);
        for (const reqCode of collectExprCodes(c.prereq)) {
          const eqs = equivOf(reqCode);
          const onPlan = Array.from(eqs).some((eq) => allPlanCodes.has(eq));
          if (!onPlan) {
            for (const eq of eqs) withExternal.add(eq);
          }
        }
        if (!evaluatePrereqExpr(c.prereq, withExternal, index)) return false;
      }
    }

    // Corequisite check (must be in same or earlier term, unless coreq isn't on the plan in fallback mode)
    if (c.coreq && !evaluatePrereqExpr(c.coreq, throughCodes, index)) {
      if (mode !== 'relax_external_prereq') return false;
      const withExternal = new Set<string>(throughCodes);
      for (const reqCode of collectExprCodes(c.coreq)) {
        const eqs = equivOf(reqCode);
        const onPlan = Array.from(eqs).some((eq) => allPlanCodes.has(eq));
        if (!onPlan) {
          for (const eq of eqs) withExternal.add(eq);
        }
      }
      if (!evaluatePrereqExpr(c.coreq, withExternal, index)) return false;
    }

    // Standing check
    if (mode === 'strict' && c.standing) {
      const needed = classification[c.standing];
      if (getHoursBeforeTerm(term) < needed) return false;
    }

    return true;
  };

  const assignToTerm = (p: PlanPlacementInput, term: string) => {
    assignments.set(p.key, term);
    remaining.delete(p.key);
    const list = placedByTerm.get(term) ?? [];
    list.push({ ...p, term, status: 'planned' });
    placedByTerm.set(term, list);
  };

  const runPass = (mode: 'strict' | 'relax_standing' | 'relax_external_prereq', loadLimit: number) => {
    for (const term of terms) {
      if (remaining.size === 0) break;
      let progress = true;
      while (progress && remaining.size > 0) {
        progress = false;
        const currentHrs = getTermHours(term);
        if (currentHrs >= loadLimit) break;

        const candidates = Array.from(remaining.values()).sort(comparePriority);
        for (const p of candidates) {
          const hrs = p.hours || 3;
          if (currentHrs + hrs > maxHours) continue;
          if (currentHrs > 0 && currentHrs + hrs > loadLimit && currentHrs >= 12) continue;
          if (canPlace(p, term, mode)) {
            assignToTerm(p, term);
            progress = true;
            break;
          }
        }
      }
    }
  };

  // Pass 1: Strict constraints targeting balanced 15-16 hr semesters
  runPass('strict', targetHours);
  // Pass 2: Still strict constraints, allow up to maxHours (17) if a few courses remain
  if (remaining.size > 0) runPass('strict', maxHours);
  // Pass 3: Relax standing threshold only (still honors prereqs, coreqs & odd/even offerings!)
  if (remaining.size > 0) runPass('relax_standing', maxHours);
  // Pass 4: Allow courses whose catalog prereq isn't on this degree plan (still respects in-plan prereq order & offerings!)
  if (remaining.size > 0) runPass('relax_external_prereq', maxHours);

  const usedTerms = Array.from(new Set(assignments.values())).sort(compareTerms);
  return {
    assignments,
    placedCount: assignments.size,
    skippedPlaceholders,
    remainingKeys: Array.from(remaining.keys()),
    usedTerms,
  };
}
