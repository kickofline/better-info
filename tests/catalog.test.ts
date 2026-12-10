import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  autoPopulatePlan,
  checkOfferedInTerm,
  checkPlanPlacements,
  formatOfferedPattern,
  formatPrereqExpr,
  indexCatalogBundle,
  lookupCatalogCourse,
  normalizeCatalogYear,
  normalizeCourseCode,
  searchCatalogCourses,
  type CatalogBundle,
} from '../src/lib/catalog';

const catalog2627 = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../src/public/data/catalog-2026-27.json'), 'utf8')
) as CatalogBundle;
const idx = indexCatalogBundle(catalog2627);

describe('catalog indexing and lookup', () => {
  it('loads 2026-27 catalog courses and resolves OBU decimal course codes', () => {
    expect(idx.courses.length).toBeGreaterThan(900);
    expect(idx.programs.length).toBeGreaterThan(100);
    const ds = lookupCatalogCourse(idx, 'CSCI 2103.0');
    expect(ds).toBeDefined();
    expect(ds?.title).toMatch(/Data Structures/i);
    expect(normalizeCourseCode('csci2103.0')).toBe('CSCI 2103');
  });

  it('normalizes catalog year strings cleanly', () => {
    expect(normalizeCatalogYear('202627')).toBe('2026-27');
    expect(normalizeCatalogYear('2025-26')).toBe('2025-26');
    expect(normalizeCatalogYear('202526')).toBe('2025-26');
    expect(normalizeCatalogYear('')).toBe('2026-27');
  });

  it('searches catalog courses by code, title, and subject', () => {
    const hits = searchCatalogCourses(idx, 'Data Structures', { subject: 'CSCI' });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].code).toBe('CSCI 2103');
  });
});

describe('deterministic catalog checking', () => {
  it('flags wrong season and odd/even year offering mismatches', () => {
    const evenSpring = idx.courses.find(
      (c) => c.offered?.terms?.length === 1 && c.offered.terms[0] === 'spring' && c.offered.years === 'even'
    );
    expect(evenSpring).toBeDefined();
    // Correct: Spring 2028 (even)
    expect(checkOfferedInTerm(evenSpring!, 'Spring 2028')).toBeNull();
    // Wrong year parity: Spring 2027 (odd)
    const wrongYear = checkOfferedInTerm(evenSpring!, 'Spring 2027');
    expect(wrongYear?.severity).toBe('warn');
    expect(wrongYear?.message).toMatch(/even-numbered years/i);
    // Wrong season: Fall 2028
    const wrongSeason = checkOfferedInTerm(evenSpring!, 'Fall 2028');
    expect(wrongSeason?.severity).toBe('warn');
    expect(wrongSeason?.message).toMatch(/spring only/i);
    expect(formatOfferedPattern(evenSpring!)).toContain('even');
  });

  it('evaluates prerequisite ordering and cross-listed equivalents', () => {
    const withPrereq = lookupCatalogCourse(idx, 'CSCI 2103');
    expect(withPrereq?.prereq).toBeDefined();
    expect(formatPrereqExpr(withPrereq!.prereq!)).toBeTruthy();

    // Missing prereq when CSCI 2103 is planned without CSCI 1053 earlier
    const badIssues = checkPlanPlacements(idx, [
      { key: 'a', code: 'CSCI 2103', term: 'Fall 2026', hours: 3, status: 'planned' },
    ]);
    expect(badIssues.get('a')?.some((i) => i.kind === 'prereq')).toBe(true);

    // Satisfied when CSCI 1053 and MATH 2073 are completed earlier
    const okIssues = checkPlanPlacements(idx, [
      { key: 'p0', code: 'CSCI 1053', term: 'Spring 2026', hours: 3, status: 'completed' },
      { key: 'p1', code: 'MATH 2073', term: 'Spring 2026', hours: 3, status: 'completed' },
      { key: 'a', code: 'CSCI 2103', term: 'Fall 2026', hours: 3, status: 'planned' },
    ]);
    expect(okIssues.get('a')?.some((i) => i.kind === 'prereq') ?? false).toBe(false);

    // Same-term prereq still flags (prereq must be strictly earlier)
    const sameTermIssues = checkPlanPlacements(idx, [
      { key: 'p0', code: 'CSCI 1053', term: 'Fall 2026', hours: 3, status: 'planned' },
      { key: 'p1', code: 'MATH 2073', term: 'Spring 2026', hours: 3, status: 'completed' },
      { key: 'a', code: 'CSCI 2103', term: 'Fall 2026', hours: 3, status: 'planned' },
    ]);
    expect(sameTermIssues.get('a')?.some((i) => i.kind === 'prereq')).toBe(true);
  });

  it('detects duplicate non-repeatable placements', () => {
    const issues = checkPlanPlacements(idx, [
      { key: 'k1', code: 'CSCI 1044', term: 'Fall 2025', hours: 4, status: 'completed' },
      { key: 'k2', code: 'CSCI 1044', term: 'Fall 2026', hours: 4, status: 'planned' },
    ]);
    expect(issues.get('k2')?.some((i) => i.kind === 'duplicate')).toBe(true);
  });

  it('allows concurrent enrollment when a course lists a code as both prereq and coreq', () => {
    const engr = lookupCatalogCourse(idx, 'ENGR 3233');
    expect(engr?.coreq).toBe('MATH 3043');
    const issues = checkPlanPlacements(idx, [
      { key: 'p1', code: 'MATH 3034', term: 'Spring 2026', hours: 4, status: 'completed' },
      { key: 'c1', code: 'MATH 3043', term: 'Fall 2026', hours: 3, status: 'planned' },
      { key: 'e1', code: 'ENGR 3233', term: 'Fall 2026', hours: 3, status: 'planned' },
    ]);
    expect(issues.get('e1')?.some((i) => i.kind === 'prereq') ?? false).toBe(false);
    expect(issues.get('e1')?.some((i) => i.kind === 'coreq') ?? false).toBe(false);
  });

  it('deduplicates standing hours across dated and undated equivalents', () => {
    // 10 three-hour courses = 30 hrs, plus a duplicate undated copy should still be 30, not 33
    const base = Array.from({ length: 9 }, (_, i) => ({
      key: `c${i}`,
      code: `HIST 100${i}`,
      term: 'Fall 2025',
      hours: 3,
      status: 'completed' as const,
    }));
    const sophCourse = idx.courses.find((c) => c.standing === 'sophomore');
    expect(sophCourse).toBeDefined();
    // 27 unique hrs (9*3) + duplicate of HIST 1000 without term should still be 27 < 29 -> standing info!
    const issues = checkPlanPlacements(idx, [
      ...base,
      { key: 'dup', code: 'HIST 1000', term: '', hours: 3, status: 'transfer' },
      { key: 'target', code: sophCourse!.code, term: 'Spring 2026', hours: 3, status: 'planned' },
    ]);
    expect(issues.get('target')?.some((i) => i.kind === 'standing')).toBe(true);
  });
});

describe('catalog-aware auto-populate', () => {
  it('places prerequisite chains in valid chronological order and skips *Select Course* placeholders', () => {
    const res = autoPopulatePlan(
      idx,
      [
        { key: 'm0', code: 'MATH 1103', term: 'Spring 2026', hours: 3, status: 'completed' },
        { key: 'ph1', code: '*Select Course*', term: '', hours: 0, status: 'unplaced' },
        { key: 'c1', code: 'CSCI 1044', term: '', hours: 4, status: 'unplaced' },
        { key: 'c2', code: 'CSCI 1053', term: '', hours: 3, status: 'unplaced' },
        { key: 'm1', code: 'MATH 2073', term: '', hours: 3, status: 'unplaced' },
        { key: 'c3', code: 'CSCI 2103', term: '', hours: 3, status: 'unplaced' },
      ],
      ['Fall 2026', 'Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028'],
      { startTerm: 'Fall 2026' }
    );

    expect(res.skippedPlaceholders).toBe(1);
    expect(res.placedCount).toBe(4);
    expect(res.assignments.has('ph1')).toBe(false);

    // CSCI 1044 must come strictly before CSCI 1053, and CSCI 1053 + MATH 2073 before CSCI 2103
    const placed = [
      { key: 'm0', code: 'MATH 1103', term: 'Spring 2026', hours: 3, status: 'completed' as const },
      { key: 'c1', code: 'CSCI 1044', term: res.assignments.get('c1')!, hours: 4, status: 'planned' as const },
      { key: 'c2', code: 'CSCI 1053', term: res.assignments.get('c2')!, hours: 3, status: 'planned' as const },
      { key: 'm1', code: 'MATH 2073', term: res.assignments.get('m1')!, hours: 3, status: 'planned' as const },
      { key: 'c3', code: 'CSCI 2103', term: res.assignments.get('c3')!, hours: 3, status: 'planned' as const },
    ];
    const issues = checkPlanPlacements(idx, placed);
    for (const p of placed) {
      expect(issues.get(p.key)?.filter((i) => i.severity === 'warn') ?? []).toEqual([]);
    }
  });

  it('respects odd/even year offering cycles when placing courses', () => {
    const evenSpring = idx.courses.find(
      (c) =>
        !c.prereq &&
        !c.standing &&
        c.offered?.terms?.length === 1 &&
        c.offered.terms[0] === 'spring' &&
        c.offered.years === 'even'
    );
    expect(evenSpring).toBeDefined();

    const res = autoPopulatePlan(
      idx,
      [{ key: 'e', code: evenSpring!.code, term: '', hours: evenSpring!.min ?? 3, status: 'unplaced' }],
      ['Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028'],
      { startTerm: 'Spring 2027' }
    );

    expect(res.assignments.get('e')).toBe('Spring 2028');
  });
});
