import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeWhatIfGpa,
  parseCampusStatus,
  parseClassSchedPage,
  parseDegreePlanDetail,
  parseDegreePlanList,
  parseFinancialInfo,
  parseGeneralAcademic,
  parseGrades,
  parseJobBoard,
  parsePortalMenu,
  parsePreBill,
  parseStudentProfile,
  parseStudentSchedule,
  parseSubSheet,
  parseTranscript,
  parseWorkStudyHours,
  parseWorkStudySummary,
  isoToObuDate,
  calcHoursBetween,
} from '../src/lib/parsers';
import { lookupPortalRoute } from '../src/lib/pageRegistry';

const FIXTURES_DIR = path.resolve(__dirname, '../mock-server/fixtures/info/p3');

function loadFixtureDoc(filename: string): Document {
  const html = fs
    .readFileSync(path.join(FIXTURES_DIR, filename), 'utf8')
    .replace(/<link[^>]*>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('OBU INFO HTML Parsers (against sanitized real fixtures)', () => {
  it('parses P4LMENU.php groups and links', () => {
    const menu = parsePortalMenu(loadFixtureDoc('P4LMENU.php.html'));
    expect(menu.studentName).toContain('Alex Student');
    expect(menu.groups.length).toBeGreaterThanOrEqual(8);
    expect(menu.allLinks.length).toBeGreaterThanOrEqual(45);
    expect(menu.allLinks.some((l) => l.href.includes('DPLIST.php'))).toBe(true);
    expect(menu.allLinks.some((l) => l.href.includes('STUSCHED.php'))).toBe(true);
    expect(menu.allLinks.some((l) => l.href.includes('CLASSSCHED.php'))).toBe(true);
  });

  it('parses STUSCHED.php semesters, courses, days, and times', () => {
    const schedules = parseStudentSchedule(loadFixtureDoc('STUSCHED.php.html'));
    expect(schedules.length).toBe(2);
    expect(schedules[0].semester).toBe('Fall 2026');
    expect(schedules[0].totalHours).toBe(18);
    expect(schedules[0].startDate).toBe('2026-08-25');
    expect(schedules[0].endDate).toBe('2026-12-17');
    expect(schedules[0].courses.length).toBe(7);

    const gameDev = schedules[0].courses.find((c) => c.code === 'CSCI 3103');
    expect(gameDev).toBeDefined();
    expect(gameDev?.dayCodes).toEqual(['T', 'R']);
    expect(gameDev?.startMin).toBe(14 * 60);
    expect(gameDev?.endMin).toBe(15 * 60 + 15);
    expect(gameDev?.room).toBe('JSC342');
  });

  it('parses live CLASSSCHED.php structure, seats, notes, and pagination', () => {
    const page = parseClassSchedPage(loadFixtureDoc('CLASSSCHED.php.html'));
    expect(page.semesterLabel).toBe('Fall 2026');
    expect(page.semesterCode).toBe('126');
    expect(page.semesters.length).toBeGreaterThanOrEqual(3);
    expect(page.currentPage).toBe(1);
    expect(page.totalPages).toBe(8);
    expect(page.offerings.length).toBeGreaterThanOrEqual(20);

    const chapel = page.offerings.find((o) => o.code === 'CHAP 1000');
    expect(chapel).toBeDefined();
    expect(chapel?.maxSeats).toBe(999);
    expect(chapel?.enrolled).toBe(998);
    expect(chapel?.openSeats).toBe(1);
    expect(chapel?.dayCodes).toEqual(['T']);
    expect(chapel?.startMin).toBe(10 * 60);

    const hnrs = page.offerings.find((o) => o.code === 'HNRS 2161');
    expect(hnrs?.isFull).toBe(true);
    expect(hnrs?.notes).toContain('History of Medicine');
  });

  it('parses DPLIST.php and strips task=Refresh for read-only safety', () => {
    const plans = parseDegreePlanList(loadFixtureDoc('DPLIST.php.html'));
    expect(plans.length).toBe(2);
    expect(plans[0].degree).toBe('BS');
    expect(plans[0].type).toBe('Primary');
    expect(plans[0].href).not.toContain('Refresh');
    expect(plans[1].degree).toBe('BA');
    expect(plans[1].type).toBe('Secondary');
  });

  it('parses DPLAN.php primary and secondary degree plans accurately', () => {
    const inProgress = new Set(['CSCI 3103', 'CYBR 3013', 'CYBR 4023']);
    const plan = parseDegreePlanDetail(
      loadFixtureDoc('DPLAN_primary.php.html'),
      '20260915145047099001',
      inProgress
    );
    expect(plan.degree).toContain('BACHELOR OF SCIENCE');
    expect(plan.major).toContain('COMPUTER SCIENCE');
    expect(plan.minor).toContain('MATHEMATICS');
    expect(plan.catalogYear).toBe('2026-27');
    expect(plan.plannedGraduation).toBe('Spring 2029');
    expect(plan.sections).toContain('COMMON CORE');
    expect(plan.sections).toContain('MAJOR(s)');
    expect(plan.sections).toContain('ELECTIVES');
    expect(plan.courses.length).toBeGreaterThan(50);

    const comp1 = plan.courses.find((c) => c.code === 'CORE 1043');
    expect(comp1?.status).toBe('transfer');
    expect(comp1?.transferSource).toContain('NATIONAL PARK COLLEGE');

    const sciInq = plan.courses.find((c) => c.code === 'CORE 2334');
    expect(sciInq?.status).toBe('not_required');
    expect(sciInq?.notes.some((n) => n.includes('PHYS 2054'))).toBe(true);

    const netSec = plan.courses.find((c) => c.code === 'CYBR 4023');
    expect(netSec?.status).toBe('in_progress');

    const plan2 = parseDegreePlanDetail(loadFixtureDoc('DPLAN_secondary.php.html'), '20261012145524099001');
    expect(plan2.degree).toContain('BACHELOR OF ARTS');
    expect(plan2.courses.length).toBeGreaterThan(40);
  });

  it('parses STTRANS.php transcript terms, GPAs, and chapel credits', () => {
    const terms = parseTranscript(loadFixtureDoc('STTRANS.php.html'));
    expect(terms.length).toBeGreaterThanOrEqual(4);
    const last = terms[terms.length - 1];
    expect(last.semester).toBe('Spring 2026');
    expect(last.cumGpa).toBe(4.0);
    expect(last.obuGpa).toBe(4.0);
    expect(last.cumHoursEarned).toBe(56);
    expect(last.chapelCredits).toBe(2);
  });

  it('parses GRADES.php and calculates What-If GPA projection', () => {
    const grades = parseGrades(loadFixtureDoc('GRADES.php.html'));
    expect(grades.semester).toBe('Fall 2026');
    expect(grades.rows.length).toBeGreaterThanOrEqual(6);

    const terms = parseTranscript(loadFixtureDoc('STTRANS.php.html'));
    const latest = terms[terms.length - 1];
    const sim: Record<string, string> = {};
    for (const r of grades.rows) sim[r.code] = 'A';
    const proj = computeWhatIfGpa(grades.rows, sim, latest);
    expect(proj.semesterGpa).toBe(4.0);
    expect(proj.projectedObuGpa).toBe(4.0);
    expect(proj.projectedCumGpa).toBe(4.0);
  });

  it('parses GENACADEMIC.php and SUBSHEET.php', () => {
    const acad = parseGeneralAcademic(loadFixtureDoc('GENACADEMIC.php.html'));
    expect(acad.artsAttended).toBe(4);
    expect(acad.artsRequired).toBe(12);
    expect(acad.honorsEvents.length).toBeGreaterThanOrEqual(1);

    const subs = parseSubSheet(loadFixtureDoc('SUBSHEET.php.html'));
    expect(subs.length).toBeGreaterThan(10);
    expect(subs.some((s) => s.substitutionInfo.includes('COLLEGE ALGEBRA'))).toBe(true);
  });

  it('parses Campus status across STUSERVINFO, USPSBOX, and STUPROFILE', () => {
    const campus = parseCampusStatus(
      loadFixtureDoc('STUSERVINFO.php.html'),
      loadFixtureDoc('USPSBOX.php.html'),
      loadFixtureDoc('STUPROFILE.php.html')
    );
    expect(campus.residenceHall).toBe('Sample Hall');
    expect(campus.chapelSeat).toContain('Row: M');
    expect(campus.chapelAbsences).toBe(3);
    expect(campus.chapelCredits).toBe(2);
    expect(campus.poBoxNumber).toBe('9999');
    expect(campus.poBoxCombination).toEqual(['10', '20', '30']);
    expect(campus.wifiName).toBe('OUACHITA');
    expect(campus.wifiPassphrase).toBe('DEMO.pass.01');
  });

  it('parses FININFO.php and REGBILL.php', () => {
    const fin = parseFinancialInfo(loadFixtureDoc('FININFO.php.html'));
    expect(fin.currentBalance).toBe(0);
    expect(fin.housingDeposit).toBe(50);
    expect(fin.statements.length).toBeGreaterThan(5);

    const bill = parsePreBill(loadFixtureDoc('REGBILL.php.html'));
    expect(bill.totalCharges).toBe(24540);
    expect(bill.totalAid).toBe(24697);
    expect(bill.balanceDue).toBe(0);
    expect(bill.lines.some((l) => l.category === 'charge')).toBe(true);
    expect(bill.lines.some((l) => l.category === 'aid')).toBe(true);
  });

  it('parses JOBBOARD.php postings', () => {
    const jobs = parseJobBoard(loadFixtureDoc('JOBBOARD.php.html'));
    expect(jobs.length).toBeGreaterThanOrEqual(10);
    expect(jobs[0].title.length).toBeGreaterThan(0);
    expect(jobs[0].employer.length).toBeGreaterThan(0);
  });

  it('parses STUPROFILE.php student details, family contacts, and Wi-Fi', () => {
    const profile = parseStudentProfile(loadFixtureDoc('STUPROFILE.php.html'));
    expect(profile.fullName).toContain('Student');
    expect(profile.preferredName).toBe('Alex');
    expect(profile.obuBox).toBe('9999');
    expect(profile.wifiName).toBe('OUACHITA');
    expect(profile.wifiPassphrase).toBe('DEMO.pass.01');
    expect(profile.contacts.length).toBeGreaterThanOrEqual(2);
    expect(profile.contacts[0].relation).toBe('Mother');
  });

  it('parses WS_STUHOURS.php and ws_stuhrssummary.php accurately', () => {
    const ws = parseWorkStudyHours(loadFixtureDoc('WS_STUHOURS.php.html'));
    expect(ws.studentName).toBe('Alex Student');
    expect(ws.supervisor).toBe('Dr. Jordan Faculty');
    expect(ws.department).toContain('MATH');
    expect(ws.hoursPaid).toBe(39.42);
    expect(ws.amountPaid).toBe(433.62);
    expect(ws.unpaidHours).toBe(15.27);
    expect(ws.hoursLeftToWork).toBe(36.22);
    expect(ws.hourlyRate).toBe(11);
    expect(ws.entries.length).toBeGreaterThanOrEqual(15);
    expect(ws.entries[0].date).toBe('12/04/2026');
    expect(ws.entries[0].hours).toBe(2.78);

    const sum = parseWorkStudySummary(loadFixtureDoc('ws_stuhrssummary.php.html'));
    expect(sum.rows.length).toBe(3);
    expect(sum.rows[0].label).toBe('10/22/2026');
    expect(sum.rows[0].hours).toBe(28.14);

    expect(isoToObuDate('2026-12-09')).toBe('12/09/2026');
    expect(calcHoursBetween('09:15', '11:30')).toBe(2.25);
  });

  it('covers 100% of P4LMENU.php routes with either a dedicated view or a registered custom page shell', () => {
    const dedicatedViews = new Set([
      'landingpage.php',
      'stusched.php',
      'p3calendar.php',
      'dplist.php',
      'dplan.php',
      'grades.php',
      'sttrans.php',
      'genacademic.php',
      'subsheet.php',
      'stuservinfo.php',
      'uspsbox.php',
      'stuprofile.php',
      'classsched.php',
      'fininfo.php',
      'regbill.php',
      'jobboard.php',
      'ws_stuhours.php',
      'ws_stuhrssummary.php',
    ]);

    const menu = parsePortalMenu(loadFixtureDoc('P4LMENU.php.html'));
    const uncovered: string[] = [];
    for (const link of menu.allLinks) {
      const u = new URL(link.href, 'https://info.obu.edu');
      const file = (u.pathname.split('/').pop() || '').toLowerCase();
      if (!dedicatedViews.has(file) && !lookupPortalRoute(u.pathname, u.search)) {
        uncovered.push(`${link.text} (${link.href})`);
      }
    }
    expect(uncovered).toEqual([]);
  });
});
