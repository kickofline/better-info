/**
 * User-initiated OBU Degree Plan actions (DPLAN.php & dpWizard.php).
 *
 * SAFETY GUARDRAILS:
 * - Every function here must ONLY be invoked in response to an explicit user click.
 * - Never submits a plan to an advisor (Submit to Advisor is intentionally omitted;
 *   students who want to declare/submit can use the native OBU page).
 * - Never deletes a Declared plan (hard guard on `detail.isDeclared` and `detail.canDelete`).
 * - Always clears the read-only in-memory HTML cache after any successful write.
 */

import { clean, directCells, directRows } from './parsers/dom';
import { parseDegreePlanDetail, parseDegreePlanList, parseNewPlanFormParams } from './parsers/degreePlan';
import type { DegreePlanCourse, DegreePlanDetail } from './parsers/types';
import { clearSafeFetchCache, parseHtmlDocument, safeFetchHtml } from './safety';

function isLoginDoc(doc: Document): boolean {
  return (
    /\blogin\b/i.test(doc.title || '') ||
    Boolean(doc.querySelector('form[action*="p3login" i], input[type="password"]'))
  );
}

function assertNotLogin(doc: Document, actionLabel: string): void {
  if (isLoginDoc(doc)) {
    throw new Error(`Your INFO session expired before ${actionLabel} could finish. Sign in again and retry.`);
  }
}

function findFormBySubmit(doc: Document, submitValue: string): HTMLFormElement | null {
  const target = submitValue.trim().toLowerCase();
  const submit = Array.from(doc.querySelectorAll<HTMLInputElement>('input[type="submit"]')).find(
    (el) => el.value.trim().toLowerCase() === target
  );
  if (submit?.form) return submit.form;
  for (const form of Array.from(doc.querySelectorAll<HTMLFormElement>('form'))) {
    const controls = Array.from(form.elements);
    if (
      controls.some(
        (el) =>
          el instanceof HTMLInputElement &&
          el.type === 'submit' &&
          el.value.trim().toLowerCase() === target
      )
    ) {
      return form;
    }
  }
  return null;
}

function getFormControls(form: HTMLFormElement): Array<HTMLInputElement | HTMLSelectElement> {
  const seen = new Set<Element>();
  const out: Array<HTMLInputElement | HTMLSelectElement> = [];
  for (const el of Array.from(form.elements)) {
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
      if (!seen.has(el)) {
        seen.add(el);
        out.push(el);
      }
    }
  }
  for (const el of Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select'))) {
    if (!seen.has(el)) {
      seen.add(el);
      out.push(el);
    }
  }
  return out;
}

function normalizeTermOptionLabel(raw: string): string {
  return clean(raw)
    .replace(/\s*\(OBU Catalog\)\s*/i, '')
    .trim();
}

function resolveSemesterCode(selectEl: HTMLSelectElement, termLabel: string): string | null {
  const target = clean(termLabel).toLowerCase();
  if (!target) return '';
  for (const opt of Array.from(selectEl.options)) {
    const label = normalizeTermOptionLabel(opt.textContent || '').toLowerCase();
    if (label === target) return opt.value;
  }
  return null;
}

function normalizeCourseNumberForObu(raw: string): string {
  const trimmed = clean(raw).toUpperCase();
  if (/^\d{4}$/.test(trimmed)) return `${trimmed}.0`;
  return trimmed;
}

function assertSameOriginPath(path: string): string {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) {
    throw new Error(`Refused cross-origin request: ${url.origin}`);
  }
  return url.pathname + url.search;
}

async function postForm(path: string, params: URLSearchParams): Promise<{ html: string; url: string }> {
  const safePath = assertSameOriginPath(path);
  const res = await fetch(safePath, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  if (!res.ok) {
    throw new Error(`OBU returned HTTP ${res.status} for ${safePath}`);
  }
  return { html: await res.text(), url: res.url };
}

async function getPage(path: string): Promise<{ html: string; url: string }> {
  const safePath = assertSameOriginPath(path);
  const res = await fetch(safePath, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`OBU returned HTTP ${res.status} for ${safePath}`);
  }
  return { html: await res.text(), url: res.url };
}

/* ------------------------------------------------------------------ */
/* Bulk Save Planned Semesters (works on BOTH Declared & Undeclared!)  */
/* ------------------------------------------------------------------ */

export interface SaveSemestersResult {
  detail: DegreePlanDetail;
  updatedCount: number;
  skippedCourses: string[];
}

export async function savePlannedSemestersToObu(
  detail: DegreePlanDetail,
  overridesByCourseId: Record<string, string>,
  inProgressCodes: Set<string> = new Set()
): Promise<SaveSemestersResult> {
  if (!detail.smtrck || !detail.editSemestersParams) {
    throw new Error('This degree plan does not expose OBU Edit Planned Semesters parameters.');
  }

  // Step 1: Load the Edit Planned Semesters form page
  const openParams = new URLSearchParams();
  for (const [k, v] of Object.entries(detail.editSemestersParams)) {
    openParams.append(k, v);
  }
  const { html: editHtml } = await postForm('/info/p3/DPLAN.php', openParams);
  const editDoc = parseHtmlDocument(editHtml);
  assertNotLogin(editDoc, 'opening planned semesters');

  // WebSmart fosters <form> outside <table>, so query PLANSEM/oldPlannedSem document-wide!
  const planSemSelects = Array.from(
    editDoc.querySelectorAll<HTMLSelectElement>('select[name^="PLANSEM["]')
  );
  const oldSemByRrn = new Map<string, string>();
  for (const inp of Array.from(editDoc.querySelectorAll<HTMLInputElement>('input[name^="oldPlannedSem["]'))) {
    const m = inp.name.match(/^oldPlannedSem\[(\d+)\]$/);
    if (m && !oldSemByRrn.has(m[1])) {
      oldSemByRrn.set(m[1], inp.value);
    }
  }

  if (planSemSelects.length === 0) {
    throw new Error('Could not find editable semester fields on OBU Edit Planned Semesters.');
  }

  // Map each PLANSEM select to its matching DegreePlanCourse via rrn or unique (section, seq, code)
  const rrnToCourse = new Map<string, DegreePlanCourse>();
  const keyToCourse = new Map<string, DegreePlanCourse>();
  const secCodeCounts = new Map<string, number>();
  for (const c of detail.courses) {
    if (c.rrn) rrnToCourse.set(c.rrn, c);
    keyToCourse.set(`${c.section}::${c.seq}::${c.code}`, c);
    const scKey = `${c.section}::${c.code}`;
    secCodeCounts.set(scKey, (secCodeCounts.get(scKey) ?? 0) + 1);
  }

  const rrnToOverrideTerm = new Map<string, { term: string; code: string }>();
  const table = editDoc.querySelector<HTMLTableElement>('table.mainlist');
  if (table) {
    let currentSection = 'GENERAL';
    for (const row of directRows(table).slice(1)) {
      const cells = directCells(row);
      const texts = cells.map((c) => clean(c.textContent));
      if (texts.length === 2 && texts[0] === '' && texts[1]) {
        currentSection = texts[1];
        continue;
      }
      const sel = row.querySelector<HTMLSelectElement>('select[name^="PLANSEM["]');
      if (!sel) continue;
      const rrnMatch = sel.name.match(/^PLANSEM\[(\d+)\]$/);
      if (!rrnMatch) continue;
      const rrn = rrnMatch[1];

      const seq = texts[1] || '';
      const dept = texts[2] || '';
      const num = (texts[3] || '').replace(/\.0$/, '');
      const code = dept && num ? `${dept} ${num}` : '';

      let matched = rrnToCourse.get(rrn);
      if (!matched) {
        const bySeq = keyToCourse.get(`${currentSection}::${seq}::${code}`);
        if (bySeq && (!bySeq.rrn || bySeq.rrn === rrn)) matched = bySeq;
      }
      if (!matched && secCodeCounts.get(`${currentSection}::${code}`) === 1) {
        const unique = detail.courses.find(
          (c) => c.code === code && c.section === currentSection && (!c.rrn || c.rrn === rrn)
        );
        if (unique) matched = unique;
      }

      if (matched && Object.prototype.hasOwnProperty.call(overridesByCourseId, matched.id)) {
        rrnToOverrideTerm.set(rrn, {
          term: overridesByCourseId[matched.id],
          code: matched.code,
        });
      }
    }
  }

  // Step 2: Build PostPlannedSemesters payload with paired PLANSEM[rrn] and oldPlannedSem[rrn]
  const saveParams = new URLSearchParams();
  saveParams.set('SMTRCK', detail.smtrck);
  saveParams.set('task', 'PostPlannedSemesters');

  let updatedCount = 0;
  const skippedCourses: string[] = [];
  const seenRrns = new Set<string>();

  for (const sel of planSemSelects) {
    const rrnMatch = sel.name.match(/^PLANSEM\[(\d+)\]$/);
    const rrn = rrnMatch?.[1];
    if (!rrn || seenRrns.has(rrn)) continue;
    if (!oldSemByRrn.has(rrn)) {
      throw new Error(`INFO semester form is missing oldPlannedSem[${rrn}]. Refusing to submit partial data.`);
    }
    seenRrns.add(rrn);

    const override = rrnToOverrideTerm.get(rrn);
    if (override) {
      const semCode = resolveSemesterCode(sel, override.term);
      if (semCode !== null) {
        saveParams.append(sel.name, semCode);
        updatedCount++;
      } else {
        saveParams.append(sel.name, sel.value);
        skippedCourses.push(`${override.code} (${override.term})`);
      }
    } else {
      saveParams.append(sel.name, sel.value);
    }
    saveParams.append(`oldPlannedSem[${rrn}]`, oldSemByRrn.get(rrn)!);
  }

  const { html: savedHtml } = await postForm('/info/p3/DPLAN.php', saveParams);
  const savedDoc = parseHtmlDocument(savedHtml);
  assertNotLogin(savedDoc, 'saving planned semesters');
  if (!savedDoc.querySelector('table.mainlist')) {
    throw new Error('INFO did not return a degree plan after saving planned semesters.');
  }
  clearSafeFetchCache();

  const freshDetail = parseDegreePlanDetail(savedDoc, detail.smtrck, inProgressCodes);
  return { detail: freshDetail, updatedCount, skippedCourses };
}

/* ------------------------------------------------------------------ */
/* Add / Update Course on Undeclared Plans                             */
/* ------------------------------------------------------------------ */

export async function addCourseToUndeclaredPlan(
  detail: DegreePlanDetail,
  opts: {
    section: string;
    dept: string;
    courseNum: string;
    termLabel?: string;
    note?: string;
  },
  inProgressCodes: Set<string> = new Set()
): Promise<DegreePlanDetail> {
  if (detail.isDeclared || !detail.canEditCourses) {
    throw new Error('Courses can only be added to Undeclared degree plans.');
  }
  const secMeta = detail.sectionMeta?.[opts.section] ?? Object.values(detail.sectionMeta || {}).find((m) => m.addHref);
  if (!secMeta?.addHref) {
    throw new Error(`No OBU Add Course link found for section "${opts.section}".`);
  }

  const addUrl = secMeta.addHref.startsWith('/') ? secMeta.addHref : `/info/p3/${secMeta.addHref}`;
  const { html: formHtml } = await getPage(addUrl);
  const doc = parseHtmlDocument(formHtml);
  assertNotLogin(doc, 'opening Add Course');

  const addForm = findFormBySubmit(doc, 'Add Course');
  if (!addForm) throw new Error('Could not locate OBU Add Course form.');
  const controls = getFormControls(addForm);

  const smtrckField = controls.find((el) => el.name === 'SMTRCK');
  if (!smtrckField || smtrckField.value !== detail.smtrck) {
    throw new Error('Add Course form did not match this draft plan. Reload and try again.');
  }

  const semSelect = controls.find(
    (el): el is HTMLSelectElement => el instanceof HTMLSelectElement && el.name === 'SCSPLN'
  );
  let semCode = '';
  if (opts.termLabel && opts.termLabel.trim()) {
    if (!semSelect) {
      throw new Error('INFO Add Course form did not include a semester selector.');
    }
    const resolved = resolveSemesterCode(semSelect, opts.termLabel);
    if (resolved === null) {
      throw new Error(`INFO does not list "${opts.termLabel}" in its semester dropdown.`);
    }
    semCode = resolved;
  }

  const fd = new URLSearchParams();
  for (const el of controls) {
    if (!el.name || el.type === 'submit') continue;
    if (el.name === 'SCDEPT') fd.append('SCDEPT', opts.dept.trim().toUpperCase());
    else if (el.name === 'SCCRSN') fd.append('SCCRSN', normalizeCourseNumberForObu(opts.courseNum));
    else if (el.name === 'SCSPLN') fd.append('SCSPLN', semCode);
    else if (el.name === 'SCNOTE') fd.append('SCNOTE', (opts.note || '').trim());
    else fd.append(el.name, el.value);
  }
  fd.append('task', 'Add Course');

  const { html: resHtml } = await postForm('/info/p3/dplan.php', fd);
  const resDoc = parseHtmlDocument(resHtml);
  assertNotLogin(resDoc, 'adding the course');
  if (!resDoc.querySelector('table.mainlist')) {
    throw new Error('INFO did not return a degree plan after adding the course.');
  }
  clearSafeFetchCache();
  return parseDegreePlanDetail(resDoc, detail.smtrck, inProgressCodes);
}

export async function updateCourseOnUndeclaredPlan(
  detail: DegreePlanDetail,
  course: DegreePlanCourse,
  opts: {
    termLabel?: string;
    note?: string;
    exceptionCode?: '' | 'N' | 'T' | 'R';
  },
  inProgressCodes: Set<string> = new Set()
): Promise<DegreePlanDetail> {
  if (detail.isDeclared || !course.editHref) {
    throw new Error('Course details can only be updated on Undeclared degree plans.');
  }

  const chgUrl = course.editHref.startsWith('/') ? course.editHref : `/info/p3/${course.editHref}`;
  const { html: formHtml } = await getPage(chgUrl);
  const doc = parseHtmlDocument(formHtml);
  assertNotLogin(doc, 'opening Update Course');

  const chgForm = findFormBySubmit(doc, 'Update Course');
  if (!chgForm) throw new Error('Could not locate OBU Update Course form.');
  const controls = getFormControls(chgForm);

  const smtrckField = controls.find((el) => el.name === 'SMTRCK');
  const rrnField = controls.find((el) => el.name === 'rrn');
  if (!smtrckField || smtrckField.value !== detail.smtrck) {
    throw new Error('Update Course form did not match this draft plan. Reload and try again.');
  }
  if (course.rrn && (!rrnField || rrnField.value !== course.rrn)) {
    throw new Error('Update Course form did not match the selected course row. Reload and try again.');
  }

  const semSelect = controls.find(
    (el): el is HTMLSelectElement => el instanceof HTMLSelectElement && el.name === 'SCSPLN'
  );
  let semCode = semSelect?.value ?? '';
  if (opts.termLabel !== undefined) {
    if (!semSelect) {
      throw new Error('INFO does not allow changing the semester on this course row.');
    }
    if (opts.termLabel.trim() === '') {
      semCode = '';
    } else {
      const resolved = resolveSemesterCode(semSelect, opts.termLabel);
      if (resolved === null) {
        throw new Error(`INFO does not list "${opts.termLabel}" in its semester dropdown.`);
      }
      semCode = resolved;
    }
  }

  const fd = new URLSearchParams();
  for (const el of controls) {
    if (!el.name || el.type === 'submit') continue;
    if (el.name === 'SCSPLN' && opts.termLabel !== undefined) fd.append('SCSPLN', semCode);
    else if (el.name === 'SCNOTE' && opts.note !== undefined) fd.append('SCNOTE', opts.note.trim());
    else if (el.name === 'SCEXCP' && opts.exceptionCode !== undefined) fd.append('SCEXCP', opts.exceptionCode);
    else fd.append(el.name, el.value);
  }
  fd.append('task', 'Update Course');

  const { html: resHtml } = await postForm('/info/p3/dplan.php', fd);
  const resDoc = parseHtmlDocument(resHtml);
  assertNotLogin(resDoc, 'updating the course');
  if (!resDoc.querySelector('table.mainlist')) {
    throw new Error('INFO did not return a degree plan after updating the course.');
  }
  clearSafeFetchCache();
  return parseDegreePlanDetail(resDoc, detail.smtrck, inProgressCodes);
}

/* ------------------------------------------------------------------ */
/* Delete Undeclared Degree Plan (NEVER Declared!)                     */
/* ------------------------------------------------------------------ */

export async function deleteUndeclaredPlan(detail: DegreePlanDetail): Promise<void> {
  if (detail.isDeclared || !detail.canDelete || !detail.smtrck) {
    throw new Error('Only Undeclared degree plans can be deleted.');
  }
  const step1 = new URLSearchParams();
  step1.set('SMTRCK', detail.smtrck);
  step1.set('task', 'Delete Degree');
  const { html: confirmHtml } = await postForm('/info/p3/DPLAN.php', step1);
  const confirmDoc = parseHtmlDocument(confirmHtml);
  assertNotLogin(confirmDoc, 'starting draft deletion');

  const confirmForm = findFormBySubmit(confirmDoc, 'Delete This Degree Plan');
  if (!confirmForm) {
    throw new Error('INFO did not show a delete confirmation for this draft plan. It may already be declared or removed.');
  }
  const confirmSmtrck = getFormControls(confirmForm).find((el) => el.name === 'SMTRCK')?.value;
  if (confirmSmtrck !== detail.smtrck) {
    throw new Error('INFO delete confirmation did not match this draft plan. Aborted.');
  }

  const step2 = new URLSearchParams();
  step2.set('SMTRCK', detail.smtrck);
  step2.set('task', 'Delete This Degree Plan');
  const { html: afterHtml } = await postForm('/info/p3/DPLAN.php', step2);
  const afterDoc = parseHtmlDocument(afterHtml);
  assertNotLogin(afterDoc, 'deleting the draft plan');
  clearSafeFetchCache();

  // Verify the plan is actually gone from DPLIST before reporting deletion
  const listHtml = await safeFetchHtml('/info/p3/DPLIST.php?P3PROG=STU_DPLIST', { forceRefresh: true });
  const listDoc = parseHtmlDocument(listHtml);
  assertNotLogin(listDoc, 'verifying draft deletion');
  const remaining = parseDegreePlanList(listDoc);
  if (remaining.some((p) => p.smtrck === detail.smtrck)) {
    throw new Error('INFO still lists this degree plan after deletion was requested.');
  }
}

/* ------------------------------------------------------------------ */
/* Create New Undeclared Degree Plan (dpWizard.php)                    */
/* ------------------------------------------------------------------ */

export interface WizardOption {
  value: string;
  label: string;
}

export interface WizardState {
  catalogYears: WizardOption[];
  selectedCatalogYear: string;
  degreeType: '1' | '2' | '';
  majors1: WizardOption[];
  selectedMajor1: string;
  wantsMajor2: 'Y' | 'N' | '';
  majors2: WizardOption[];
  selectedMajor2: string;
  wantsMinor1: 'Y' | 'N' | '';
  minors1: WizardOption[];
  selectedMinor1: string;
  canFinish: boolean;
  /** Hidden params for changing catalog year */
  yearHiddenParams: Record<string, string>;
}

function readSelectOptions(doc: Document, name: string): { options: WizardOption[]; selected: string } {
  const sel = doc.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
  if (!sel) return { options: [], selected: '' };
  const options = Array.from(sel.options)
    .filter((o) => o.value.trim() !== '')
    .map((o) => ({
      value: o.value,
      label: clean(o.textContent || ''),
    }));
  return { options, selected: sel.value || '' };
}

function readCheckedRadio(doc: Document, name: string): string {
  const checked = doc.querySelector<HTMLInputElement>(`input[type="radio"][name="${name}"]:checked`);
  return checked?.value || '';
}

function parseWizardDoc(doc: Document): WizardState {
  const yr = readSelectOptions(doc, 'DTHYR');
  const m1 = readSelectOptions(doc, 'SMMAJ1');
  const m2 = readSelectOptions(doc, 'SMMAJ2');
  const min1 = readSelectOptions(doc, 'SMMIN1');

  const yearHiddenParams: Record<string, string> = {};
  for (const name of ['task', 'MCACYR', 'SFPRFN', 'SFLNAM', 'SFID']) {
    const inp = doc.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`);
    if (inp) yearHiddenParams[name] = inp.value;
  }

  const continueBtn = doc.querySelector<HTMLInputElement>('input[type="submit"][value="Continue"]');

  return {
    catalogYears: yr.options,
    selectedCatalogYear: yr.selected,
    degreeType: (readCheckedRadio(doc, 'SMDEGT') as '1' | '2' | '') || '',
    majors1: m1.options,
    selectedMajor1: m1.selected,
    wantsMajor2: (readCheckedRadio(doc, 'DoMaj2') as 'Y' | 'N' | '') || '',
    majors2: m2.options,
    selectedMajor2: m2.selected,
    wantsMinor1: (readCheckedRadio(doc, 'DoMin1') as 'Y' | 'N' | '') || '',
    minors1: min1.options,
    selectedMinor1: min1.selected,
    canFinish: Boolean(continueBtn),
    yearHiddenParams,
  };
}

export async function startDegreePlanWizard(): Promise<WizardState> {
  const listHtml = await safeFetchHtml('/info/p3/DPLIST.php?P3PROG=STU_DPLIST', { forceRefresh: true });
  const listDoc = parseHtmlDocument(listHtml);
  const startParams = parseNewPlanFormParams(listDoc);
  if (!startParams) {
    throw new Error('Could not find the Build New Degree Plan form on DPLIST.php.');
  }
  const fd = new URLSearchParams();
  for (const [k, v] of Object.entries(startParams)) {
    fd.append(k, v);
  }
  const { html } = await postForm('/info/p3/dpWizard.php', fd);
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardCatalogYear(state: WizardState, catalogYearCode: string): Promise<WizardState> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(state.yearHiddenParams)) {
    qs.set(k, v);
  }
  qs.set('DTHYR', catalogYearCode);
  const { html } = await getPage(`/info/p3/dpWizard.php?${qs.toString()}`);
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardDegreeType(degreeType: '1' | '2'): Promise<WizardState> {
  const { html } = await getPage(`/info/p3/dpWizard.php?SMDEGT=${encodeURIComponent(degreeType)}`);
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardMajor1(majorCode: string): Promise<WizardState> {
  const { html } = await getPage(
    `/info/p3/dpWizard.php?fieldname=SMMAJ1&SMMAJ1=${encodeURIComponent(majorCode)}`
  );
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardWantsMajor2(wants: 'Y' | 'N'): Promise<WizardState> {
  const { html } = await getPage(`/info/p3/dpWizard.php?DoMaj2=${wants}`);
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardMajor2(majorCode: string): Promise<WizardState> {
  const { html } = await getPage(
    `/info/p3/dpWizard.php?fieldname=SMMAJ2&SMMAJ2=${encodeURIComponent(majorCode)}`
  );
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardWantsMinor1(wants: 'Y' | 'N'): Promise<WizardState> {
  const { html } = await getPage(`/info/p3/dpWizard.php?DoMin1=${wants}`);
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function setWizardMinor1(minorCode: string): Promise<WizardState> {
  const { html } = await getPage(
    `/info/p3/dpWizard.php?fieldname=SMMIN1&SMMIN1=${encodeURIComponent(minorCode)}`
  );
  return parseWizardDoc(parseHtmlDocument(html));
}

export async function finishDegreePlanWizard(
  inProgressCodes: Set<string> = new Set()
): Promise<{ smtrck: string; detail: DegreePlanDetail }> {
  const { html, url } = await getPage('/info/p3/dpWizard.php?task=Continue');
  const doc = parseHtmlDocument(html);
  assertNotLogin(doc, 'creating the draft plan');
  clearSafeFetchCache();

  const smtrckMatch =
    url.match(/SMTRCK=([^&]+)/i) || html.match(/name="SMTRCK"\s+value="?([^"\s>]+)"?/i);
  const smtrck = smtrckMatch?.[1] || '';
  if (!smtrck || !doc.querySelector('table.mainlist')) {
    throw new Error('INFO did not confirm the new draft plan. Reload Degree Plans to check before trying again.');
  }
  const detail = parseDegreePlanDetail(doc, smtrck, inProgressCodes);
  return { smtrck, detail };
}
