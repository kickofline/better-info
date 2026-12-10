import { inferCreditsFromCourseNumber } from '../ics';
import { clean, directCells, directRows } from './dom';
import type {
  CourseStatus,
  DegreePlanCourse,
  DegreePlanDetail,
  DegreePlanSectionMeta,
  DegreePlanSummary,
} from './types';

function normalizeCourseNum(raw: string): string {
  return clean(raw).replace(/\.0$/, '');
}

const SEASON_ORDER: Record<string, number> = {
  winter: 0,
  spring: 1,
  may: 2,
  summer: 3,
  fall: 4,
};

export function compareTerms(a: string, b: string): number {
  const parse = (t: string): [number, number] => {
    const m = t.trim().match(/^(Winter|Spring|May(?:\s+Term)?|Summer|Fall)\s+(\d{4})$/i);
    if (!m) return [9999, 9];
    const seasonKey = m[1].toLowerCase().split(' ')[0];
    return [Number(m[2]), SEASON_ORDER[seasonKey] ?? 5];
  };
  const [ya, sa] = parse(a);
  const [yb, sb] = parse(b);
  if (ya !== yb) return ya - yb;
  if (sa !== sb) return sa - sb;
  return a.localeCompare(b);
}

export function parseDegreePlanList(doc: Document): DegreePlanSummary[] {
  const table = doc.querySelector<HTMLTableElement>('table.mainlist');
  if (!table) return [];

  const plans: DegreePlanSummary[] = [];
  const rows = directRows(table);
  for (let i = 1; i < rows.length; i++) {
    const cells = directCells(rows[i]);
    if (cells.length < 9) continue;

    const link = cells[0].querySelector('a');
    const rawHref = link?.getAttribute('href') || '';
    const smtrckMatch = rawHref.match(/SMTRCK=([^&]+)/i);
    const smtrck = smtrckMatch ? smtrckMatch[1] : `plan-${i}`;
    // Always strip task=Refresh for strictly read-only viewing
    const href = `/info/p3/DPLAN.php?SMTRCK=${encodeURIComponent(smtrck)}`;

    plans.push({
      smtrck,
      href,
      degree: clean(cells[1]?.textContent),
      type: clean(cells[2]?.textContent),
      seq: clean(cells[3]?.textContent),
      created: clean(cells[4]?.textContent),
      declared: clean(cells[5]?.textContent),
      major: clean(cells[6]?.textContent),
      catalogYear: clean(cells[7]?.textContent),
      plannedGraduation: clean(cells[8]?.textContent),
      createdBy: clean(cells[9]?.textContent),
    });
  }
  return plans;
}

export function parseNewPlanFormParams(doc: Document): Record<string, string> | null {
  const form = doc.querySelector<HTMLFormElement>('form[action*="dpWizard.php" i]');
  if (!form) return null;
  const params: Record<string, string> = {};
  for (const el of Array.from(form.querySelectorAll<HTMLInputElement>('input'))) {
    if (!el.name) continue;
    params[el.name] = el.value;
  }
  return Object.keys(params).length > 0 ? params : null;
}

export function parseDegreePlanDetail(
  doc: Document,
  smtrck = '',
  inProgressCodes: Set<string> = new Set()
): DegreePlanDetail {
  const fullText = clean(doc.body?.textContent || '');

  const extractField = (label: string): string => {
    const tds = Array.from(doc.querySelectorAll('#contents table td'));
    for (const td of tds) {
      const txt = clean(td.textContent);
      const rx = new RegExp(`^${label}:\\s*(.+)$`, 'i');
      const m = txt.match(rx);
      if (m) return clean(m[1]);
    }
    return '';
  };

  const firstTable = doc.querySelector<HTMLTableElement>('#contents > table, #contents table');
  const studentHeader = clean(firstTable?.rows?.[0]?.cells?.[0]?.textContent || '');
  const plannedGraduation = extractField('Planned Graduation');
  const approvalRaw = extractField('Approval Grid');
  let approvalGrid = approvalRaw;
  let nextApprovalLevel = '';
  const nextIdx = approvalRaw.indexOf('Next Level:');
  if (nextIdx >= 0) {
    approvalGrid = clean(approvalRaw.slice(0, nextIdx));
    nextApprovalLevel = clean(approvalRaw.slice(nextIdx + 'Next Level:'.length));
  }

  const degree = extractField('Degree');
  const major = extractField('Major');
  const minor = extractField('Minor');
  const catalogYear = extractField('Catalog Year');
  const dateDeclared = extractField('Date Degree Declared');

  let advisor = '';
  const advMatch = fullText.match(/Advisor:\s*([A-Za-z .,'-]+?)(?:\s+Version:|\s+Arkansas|$)/i);
  if (advMatch) advisor = clean(advMatch[1]);

  // Extract Edit Planned Semesters form hidden parameters
  let editSemestersParams: Record<string, string> | undefined;
  let canDelete = false;
  for (const form of Array.from(doc.querySelectorAll<HTMLFormElement>('form'))) {
    const inputs = Array.from(form.querySelectorAll<HTMLInputElement>('input'));
    if (inputs.some((i) => i.type === 'submit' && /edit planned semesters/i.test(i.value))) {
      const params: Record<string, string> = {};
      for (const inp of inputs) {
        if (inp.name) params[inp.name] = inp.value;
      }
      editSemestersParams = params;
    }
    if (inputs.some((i) => i.type === 'submit' && /delete degree/i.test(i.value))) {
      canDelete = true;
    }
  }

  const table = doc.querySelector<HTMLTableElement>('table.mainlist');
  const sections: string[] = [];
  const sectionMeta: Record<string, DegreePlanSectionMeta> = {};
  const courses: DegreePlanCourse[] = [];
  let currentSection = 'GENERAL';
  let canEditCourses = false;

  if (table) {
    const rows = directRows(table);
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const cellEls = directCells(row);
      const cells = cellEls.map((c) => clean(c.textContent));
      if (cells.length === 0) continue;

      // Section header row: typically 2 cells like ["", "COMMON CORE"]
      // On Undeclared plans, cell 0 holds <a href="dplan.php?task=beginmanage&mode=Add&...&SCDCAT=51&SCCTLV=1&...">
      if (cells.length === 2 && cells[0] === '' && cells[1]) {
        currentSection = cells[1];
        if (!sections.includes(currentSection)) sections.push(currentSection);
        const addAnchor = cellEls[0]?.querySelector<HTMLAnchorElement>('a[href*="mode=Add" i]');
        const addHref = addAnchor?.getAttribute('href') || undefined;
        let catCode: string | undefined;
        if (addHref) {
          canEditCourses = true;
          const catMatch = addHref.match(/SCDCAT=([^&]+)/i);
          const lvlMatch = addHref.match(/SCCTLV=([^&]+)/i);
          if (catMatch) catCode = lvlMatch ? `${catMatch[1]}_${lvlMatch[1]}` : catMatch[1];
        }
        sectionMeta[currentSection] = {
          name: currentSection,
          addHref,
          catCode,
        };
        continue;
      }

      // Transfer detail row: 5 cells like ["", "", "ENG", "1113.0", "Transfer - NATIONAL PARK COLLEGE, AR"]
      if (cells.length === 5 && cells[4].toLowerCase().includes('transfer')) {
        if (courses.length > 0) {
          const prev = courses[courses.length - 1];
          prev.transferSource = `${cells[2]} ${normalizeCourseNum(cells[3])} (${cells[4]})`.trim();
        }
        continue;
      }

      // Advisor note / "Not Required" row: 3 cells like ["", "Not Required", "Satisfied by PHYS 2054"]
      if (cells.length === 3) {
        if (courses.length > 0) {
          const prev = courses[courses.length - 1];
          const tag = cells[1];
          const note = cells[2];
          if (tag.toLowerCase() === 'not required') {
            prev.status = 'not_required';
          }
          if (note) prev.notes.push(note);
        }
        continue;
      }

      // Standard course row: 11 cells
      // [0]=Action, [1]=Sec, [2]=Dept, [3]=Course, [4]=Description, [5]=Hours, [6]=Grade, [7]=Credit, [8]=JR/SR, [9]=Plan/Complete Sem, [10]=Course Level
      if (cells.length >= 10) {
        const editAnchor = cellEls[0]?.querySelector<HTMLAnchorElement>('a[href*="mode=Change" i]');
        const editHref = editAnchor?.getAttribute('href') || undefined;
        let rrn: string | undefined;
        if (editHref) {
          canEditCourses = true;
          const rrnMatch = editHref.match(/rrn=(\d+)/i);
          if (rrnMatch) rrn = rrnMatch[1];
        }

        const seq = cells[1] || '';
        const dept = cells[2] || '';
        const courseRaw = cells[3] || '';
        const description = cells[4] || '';
        const hoursParsed = Number(cells[5]) || 0;
        const grade = cells[6] || '';
        const creditFlag = cells[7] || '';
        const jrSrFlag = cells[8] || '';
        const term = cells[9] || '';
        const courseLevel = cells[10] || '';

        if (!dept && !description) continue;

        const course = normalizeCourseNum(courseRaw);
        const code = dept && course ? `${dept} ${course}` : description.slice(0, 16);
        const inferredHours = hoursParsed > 0 ? hoursParsed : inferCreditsFromCourseNumber(courseRaw);

        let status: CourseStatus = 'unplaced';
        if (grade) {
          const baseGrade = grade.replace(/[+-]$/, '').toUpperCase();
          if (baseGrade === 'IP') {
            status = 'in_progress';
          } else if (['F', 'W', 'WF', 'WP', 'I', 'NC', 'U', 'AU'].includes(baseGrade)) {
            status = 'unplaced';
          } else {
            status = creditFlag.toUpperCase() === 'T' ? 'transfer' : 'completed';
          }
        } else if (inProgressCodes.has(code)) {
          status = 'in_progress';
        } else if (term) {
          status = 'planned';
        }

        courses.push({
          id: `${currentSection}::${seq || i}::${code}`,
          section: currentSection,
          seq,
          dept,
          course,
          code,
          description,
          hours: hoursParsed,
          inferredHours,
          grade,
          creditFlag,
          jrSrFlag,
          term,
          courseLevel,
          status,
          notes: [],
          rrn,
          editHref,
        });
      }
    }
  }

  const isDeclared = Boolean(dateDeclared) || (!canDelete && !canEditCourses);

  return {
    smtrck,
    studentHeader,
    plannedGraduation,
    approvalGrid,
    nextApprovalLevel,
    degree,
    major,
    minor,
    catalogYear,
    advisor,
    dateDeclared,
    sections,
    courses,
    isDeclared,
    canEditCourses,
    canDelete,
    sectionMeta,
    editSemestersParams,
  };
}
