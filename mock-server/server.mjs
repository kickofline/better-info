import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(__dirname, 'fixtures');
const PUBLIC_DATA = path.resolve(__dirname, '../src/public/data');
const PORT = Number(process.env.MOCK_PORT || 4173);

// In-memory state for mock degree plan wizard & semester/course edits
const mockState = {
  wizard: { catalogYear: '202627', degreeType: '', major1: '', wantsMaj2: '', major2: '', wantsMin1: '', minor1: '' },
  undeclaredPlans: new Map(), // smtrck -> { major, catalogYear, courses: Array<...> }
  semesterOverrides: new Map(), // `${smtrck}::${rrn}` -> { code, label }
};

const MOCK_SEM_OPTIONS = [
  ['', 'Unplanned'],
  ['666', 'Fall 2026'],
  ['671', 'Winter 2027'],
  ['672', 'Spring 2027'],
  ['674', 'Summer 2027'],
  ['676', 'Fall 2027'],
  ['681', 'Winter 2028'],
  ['682', 'Spring 2028'],
  ['684', 'Summer 2028'],
  ['686', 'Fall 2028'],
  ['691', 'Winter 2029'],
  ['692', 'Spring 2029'],
];

const MOCK_MAJORS = [
  ['463002B', 'BS COMPUTER SCIENCE Applied Emphasis'],
  ['463003B', 'BS COMPUTER SCIENCE Game and Mobile Dev Emphasis'],
  ['15P001B', 'BA CYBERSECURITY Cybersecurity (CYBR)'],
  ['43M001B', 'BS APPLIED MATHEMATICS'],
  ['104001B', 'BA ACCOUNTING'],
];

const MOCK_MINORS = [
  ['000041M', 'MATHEMATICS'],
  ['000063M', 'COMPUTER SCIENCE'],
  ['000018M', 'BUSINESS ADMINISTRATION'],
];

function renderMockWizard() {
  const w = mockState.wizard;
  const opt = (list, sel) =>
    `<option value="">Please Select</option>` +
    list.map(([v, l]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${l}</option>`).join('');
  let html = `<!doctype html><html><head><title>Degree Plan</title></head><body><div id="page"><div id="container"><h3>Adding a New Degree Plan</h3>`;
  html += `<table><tr><form action="dpWizard.php" method="get"><input type="hidden" name="task" value="default"><input type="hidden" name="MCACYR" value="202526"><input type="hidden" name="SFPRFN" value="Alex"><input type="hidden" name="SFLNAM" value="Student"><input type="hidden" name="SFID" value="99001"><td><select name="DTHYR"><option value="202526"${w.catalogYear === '202526' ? ' selected' : ''}>2025-26</option><option value="202627"${w.catalogYear === '202627' ? ' selected' : ''}>2026-27</option></select></td></form></tr></table>`;
  html += `<table><tr><form action="dpWizard.php" method="get"><td><input type="radio" name="SMDEGT" value="2"${w.degreeType === '2' ? ' checked' : ''}><input type="radio" name="SMDEGT" value="1"${w.degreeType === '1' ? ' checked' : ''}></td></form></tr></table>`;
  if (w.degreeType) {
    html += `<table><tr><form action="dpWizard.php" method="get"><input type="hidden" name="fieldname" value="SMMAJ1"><td><select name="SMMAJ1">${opt(MOCK_MAJORS, w.major1)}</select></td></form></tr></table>`;
  }
  if (w.major1) {
    html += `<table><tr><form action="dpWizard.php" method="get"><td><input type="radio" name="DoMaj2" value="Y"${w.wantsMaj2 === 'Y' ? ' checked' : ''}><input type="radio" name="DoMaj2" value="N"${w.wantsMaj2 === 'N' ? ' checked' : ''}></td></form></tr></table>`;
  }
  if (w.wantsMaj2 === 'Y') {
    html += `<table><tr><form action="dpWizard.php" method="get"><input type="hidden" name="fieldname" value="SMMAJ2"><td><select name="SMMAJ2">${opt(MOCK_MAJORS, w.major2)}</select></td></form></tr></table>`;
  }
  if (w.wantsMaj2 === 'N' || w.major2) {
    html += `<table><tr><form action="dpWizard.php" method="get"><td><input type="radio" name="DoMin1" value="Y"${w.wantsMin1 === 'Y' ? ' checked' : ''}><input type="radio" name="DoMin1" value="N"${w.wantsMin1 === 'N' ? ' checked' : ''}></td></form></tr></table>`;
  }
  if (w.wantsMin1 === 'Y') {
    html += `<table><tr><form action="dpWizard.php" method="get"><input type="hidden" name="fieldname" value="SMMIN1"><td><select name="SMMIN1">${opt(MOCK_MINORS, w.minor1)}</select></td></form></tr></table>`;
  }
  if (w.wantsMin1 === 'N' || w.minor1) {
    html += `<table><tr><form action="dpWizard.php" method="get"><td><input type="submit" name="task" value="Continue"></td></form></tr></table>`;
  }
  html += `</div></div></body></html>`;
  return html;
}

function renderMockUndeclaredPlan(smtrck, plan, editSemesters = false) {
  const semLabelByCode = Object.fromEntries(MOCK_SEM_OPTIONS);
  const rowsHtml = plan.courses
    .map((c, idx) => {
      const ov = mockState.semesterOverrides.get(`${smtrck}::${c.rrn}`);
      const term = ov ? ov.label : c.term;
      const semCode = ov ? ov.code : (MOCK_SEM_OPTIONS.find(([, l]) => l === term)?.[0] ?? '');
      const semCell =
        editSemesters && !c.grade
          ? `<select name="PLANSEM[${c.rrn}]">${MOCK_SEM_OPTIONS.map(
              ([v, l]) => `<option value="${v}"${v === semCode ? ' selected' : ''}>${l}</option>`
            ).join('')}</select><input type="hidden" name="oldPlannedSem[${c.rrn}]" value="${semCode}">`
          : term;
      return `<tr class="${idx % 2 === 0 ? 'altcol2' : 'altcol1'}"><td><table class="actions"><tr><td><a href="DPLAN.php?task=beginmanage&mode=Change&rrn=${c.rrn}&SMTRCK=${smtrck}"><img src="/icons2/edit.gif" alt="Edit"></a></td></tr></table></td><td>${c.seq}</td><td>${c.dept}</td><td>${c.course}</td><td>${c.desc}</td><td>${c.hours}</td><td>${c.grade}</td><td></td><td>${c.jrSr || ''}</td><td>${semCell}</td><td>${c.level}</td></tr>`;
    })
    .join('');

  return `<!doctype html><html><head><title>Degree Plan</title></head><body><div id="page"><div id="container"><div id="contents"><h2>Degree Plan</h2><table><tr><td>99001 Alex Student</td><td></td></tr></table><table><tr><td><b>Degree: </b>BACHELOR OF SCIENCE</td><td></td></tr><tr><td colspan="2"><b>Major: </b>${plan.major}</td></tr><tr><td><b>Catalog Year: </b>${plan.catalogYear}</td><td><b>Advisor: </b>Dr. Advisor</td></tr><tr><td><b>Version: </b>2</td><td></td></tr></table><form action="DPLAN.php" method="POST"><input type="submit" name="task" value="Edit Planned Semesters"><input type="hidden" name="SMTRCK" value="${smtrck}"><input type="hidden" name="idno" value="99001"><input type="hidden" name="degr" value="4"><input type="hidden" name="degt" value="1"><input type="hidden" name="dseq" value="2"></form><form action="DPLAN.php" method="POST"><input type="submit" name="task" value="Delete Degree"><input type="hidden" name="SMTRCK" value="${smtrck}"></form>${
    editSemesters
      ? `<form action="DPLAN.php" method="post"><input type="hidden" name="SMTRCK" value="${smtrck}"><input type="hidden" name="task" value="PostPlannedSemesters"><input type="submit" value="Save Semester Changes"></form>`
      : ''
  }<table class="mainlist"><tr><th>Action</th><th>Sec</th><th>Dept</th><th>Course</th><th>Description</th><th>Hours</th><th>Grade</th><th>Credit</th><th>JR/SR</th><th>Plan/Complete Sem</th><th>Course Level</th></tr><tr class="altcol1"><td><a href="dplan.php?task=beginmanage&mode=Add&SCIDNO=99001&SCDEG=4&SCDEGT=1&SCDSEQ=2&SCDCAT=51&SCCTLV=1&SMTRCK=${smtrck}"><img src="/Icons2/add.gif"></a></td><td colspan="10"><b><u>MAJOR(S)</u></b></td></tr>${rowsHtml}</table></div></div></div></body></html>`;
}

const ROUTE_MAP = {
  '/': 'info/p3/P4LMENU.php.html',
  '/info/p3/P4LMENU.php': 'info/p3/P4LMENU.php.html',
  '/info/p3/landingpage.php': 'info/p3/landingpage.php.html',
  '/info/p3/LANDINGPAGE.php': 'info/p3/landingpage.php.html',
  '/info/p3/DPLIST.php': 'info/p3/DPLIST.php.html',
  '/info/p3/STUSCHED.php': 'info/p3/STUSCHED.php.html',
  '/info/p3/CLASSSCHED.php': 'info/p3/CLASSSCHED.php.html',
  '/info/p3/GRADES.php': 'info/p3/GRADES.php.html',
  '/info/p3/STTRANS.php': 'info/p3/STTRANS.php.html',
  '/info/p3/GENACADEMIC.php': 'info/p3/GENACADEMIC.php.html',
  '/info/p3/SUBSHEET.php': 'info/p3/SUBSHEET.php.html',
  '/info/p3/STUSERVINFO.php': 'info/p3/STUSERVINFO.php.html',
  '/info/p3/USPSBOX.php': 'info/p3/USPSBOX.php.html',
  '/info/p3/STUPROFILE.php': 'info/p3/STUPROFILE.php.html',
  '/info/p3/FININFO.php': 'info/p3/FININFO.php.html',
  '/info/p3/REGBILL.php': 'info/p3/REGBILL.php.html',
  '/info/p3/JOBBOARD.php': 'info/p3/JOBBOARD.php.html',
  '/info/p3/P3Calendar.php': 'info/p3/P3Calendar.php.html',
  '/info/p3/p3Calendar.php': 'info/p3/P3Calendar.php.html',
  '/info/p3/WS_STUHOURS.php': 'info/p3/WS_STUHOURS.php.html',
  '/info/p3/WS_StuHours.php': 'info/p3/WS_STUHOURS.php.html',
  '/info/p3/ws_stuhours.php': 'info/p3/WS_STUHOURS.php.html',
  '/info/p3/ws_stuhrssummary.php': 'info/p3/ws_stuhrssummary.php.html',
  '/info/P4/main.css': 'info/P4/main.css',
  '/info/P4/tables.css': 'info/P4/tables.css',
  '/info/P4/custom.css': 'info/P4/custom.css',
  '/websmart/v6.6/Idaho/css/screen.css': 'websmart/v6.6/Idaho/css/screen.css',
};

function stripExternalAssets(html) {
  // Keep mock server 100% offline so dev/tests never touch omega.obu.edu or ajax.googleapis.com
  return html
    .replace(/https?:\/\/omega\.obu\.edu\/[^"'\s)]+/gi, '/mock-noop')
    .replace(/https?:\/\/ajax\.googleapis\.com\/[^"'\s)]+/gi, '/mock-noop')
    .replace(/\/info\/P4\/src\/js\/jquery\.mmenu\.min\.all\.js/gi, '/mock-noop')
    .replace(/\/websmart\/v6\.6\/javascript\/esdiapi009\.js/gi, '/mock-noop');
}

function sendFixture(res, relPath, contentType = 'text/html; charset=utf-8') {
  const full = path.join(FIXTURES, relPath);
  if (!fs.existsSync(full)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Missing fixture: ${relPath}`);
    return;
  }
  let body = fs.readFileSync(full, 'utf8');
  if (contentType.startsWith('text/html')) {
    body = stripExternalAssets(body);
  }
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;
  const lowerPath = pathname.toLowerCase();

  // Serve compacted catalog bundles from src/public/data/
  if (lowerPath.startsWith('/data/') && lowerPath.endsWith('.json')) {
    const file = path.basename(pathname);
    const full = path.join(PUBLIC_DATA, file);
    if (fs.existsSync(full)) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(full, 'utf8'));
      return;
    }
  }

  // Handle POST requests: simulate safe mock degree plan mutations, block everything else
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const form = new URLSearchParams(raw);
      if (lowerPath === '/info/p3/dpwizard.php') {
        mockState.wizard = { catalogYear: '202627', degreeType: '', major1: '', wantsMaj2: '', major2: '', wantsMin1: '', minor1: '' };
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderMockWizard());
        return;
      }
      if (lowerPath === '/info/p3/dplan.php') {
        const smtrck = form.get('SMTRCK') || '';
        const task = form.get('task') || '';
        const plan = mockState.undeclaredPlans.get(smtrck);
        if (task === 'Edit Planned Semesters' && plan) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderMockUndeclaredPlan(smtrck, plan, true));
          return;
        }
        if (task === 'PostPlannedSemesters' && plan) {
          const semMap = Object.fromEntries(MOCK_SEM_OPTIONS);
          for (const [k, v] of form.entries()) {
            const m = k.match(/^PLANSEM\[(\d+)\]$/);
            if (m) mockState.semesterOverrides.set(`${smtrck}::${m[1]}`, { code: v, label: v ? semMap[v] || '' : '' });
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderMockUndeclaredPlan(smtrck, plan, false));
          return;
        }
        if (task === 'Add Course' && plan) {
          const semMap = Object.fromEntries(MOCK_SEM_OPTIONS);
          const dept = (form.get('SCDEPT') || 'CSCI').toUpperCase();
          const course = form.get('SCCRSN') || '2423.0';
          const semCode = form.get('SCSPLN') || '';
          plan.courses.push({
            rrn: String(900000 + plan.courses.length + 1),
            seq: String((plan.courses.length + 1) * 10),
            dept,
            course,
            desc: `${dept} ${course.replace(/\.0$/, '')}`,
            hours: '',
            grade: '',
            term: semCode ? semMap[semCode] || '' : '',
            level: 'Junior',
          });
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderMockUndeclaredPlan(smtrck, plan, false));
          return;
        }
        if (task === 'Update Course' && plan) {
          const semMap = Object.fromEntries(MOCK_SEM_OPTIONS);
          const rrn = form.get('rrn') || '';
          const course = plan.courses.find((c) => c.rrn === rrn);
          if (course) {
            const semCode = form.get('SCSPLN') || '';
            course.term = semCode ? semMap[semCode] || '' : '';
            mockState.semesterOverrides.delete(`${smtrck}::${rrn}`);
            course.note = form.get('SCNOTE') || '';
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderMockUndeclaredPlan(smtrck, plan, false));
          return;
        }
        if (task === 'Delete Degree') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            `<!doctype html><html><body><form action="DPLAN.php" method="POST"><input type="hidden" name="SMTRCK" value="${smtrck}"><input type="submit" name="task" value="Delete This Degree Plan"></form></body></html>`
          );
          return;
        }
        if (task === 'Delete This Degree Plan') {
          mockState.undeclaredPlans.delete(smtrck);
          sendFixture(res, 'info/p3/DPLIST.php.html');
          return;
        }
      }

      console.warn(`[MOCK BLOCKED ${req.method}] ${pathname}${url.search} body=${raw.slice(0, 300)}`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<!doctype html><html><body style="font-family:sans-serif;padding:24px">` +
          `<h2>Mock Server Dry-Run (POST Blocked)</h2>` +
          `<p>Target: <code>${pathname}${url.search}</code></p>` +
          `<pre>${raw.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</pre>` +
          `<p><a href="javascript:history.back()">Go Back</a></p></body></html>`
      );
    });
    return;
  }

  // Mock dpWizard.php GET steps
  if (lowerPath === '/info/p3/dpwizard.php') {
    const q = url.searchParams;
    if (q.get('DTHYR')) mockState.wizard.catalogYear = q.get('DTHYR');
    if (q.get('SMDEGT')) mockState.wizard.degreeType = q.get('SMDEGT');
    if (q.get('SMMAJ1')) mockState.wizard.major1 = q.get('SMMAJ1');
    if (q.get('DoMaj2')) mockState.wizard.wantsMaj2 = q.get('DoMaj2');
    if (q.get('SMMAJ2')) mockState.wizard.major2 = q.get('SMMAJ2');
    if (q.get('DoMin1')) mockState.wizard.wantsMin1 = q.get('DoMin1');
    if (q.get('SMMIN1')) mockState.wizard.minor1 = q.get('SMMIN1');
    if (q.get('task') === 'Continue') {
      const smtrck = `20261209${String(Date.now()).slice(-6)}99001`;
      const majLabel = MOCK_MAJORS.find(([v]) => v === mockState.wizard.major1)?.[1] || 'COMPUTER SCIENCE (Applied Emphasis)';
      const plan = {
        major: majLabel,
        catalogYear: mockState.wizard.catalogYear === '202526' ? '2025-26' : '2026-27',
        courses: [
          { rrn: '900001', seq: '10', dept: 'CSCI', course: '1044.0', desc: 'PROGRAMMING I', hours: '4.0', grade: 'A', term: 'Fall 2025', level: 'Freshman' },
          { rrn: '900002', seq: '20', dept: 'CSCI', course: '1053.0', desc: 'PROGRAMMING II', hours: '3.0', grade: 'A', term: 'Spring 2026', level: 'Freshman' },
          { rrn: '900003', seq: '30', dept: 'CSCI', course: '2103.0', desc: 'DATA STRUCTURES', hours: '', grade: '', term: 'Fall 2026', level: 'Sophomore' },
          { rrn: '900004', seq: '40', dept: 'CSCI', course: '3103.0', desc: 'ALGORITHMS', hours: '', grade: '', term: 'Spring 2027', level: 'Junior', jrSr: 'Y' },
          { rrn: '900005', seq: '50', dept: 'CSCI', course: '4013.0', desc: 'OPERATING SYSTM', hours: '', grade: '', term: '', level: 'Senior', jrSr: 'Y' },
        ],
      };
      mockState.undeclaredPlans.set(smtrck, plan);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderMockUndeclaredPlan(smtrck, plan, false));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderMockWizard());
    return;
  }

  // Mock DPLAN.php mode=Add / mode=Change forms for undeclared plans
  if (lowerPath === '/info/p3/dplan.php' && url.searchParams.get('task') === 'beginmanage') {
    const smtrck = url.searchParams.get('SMTRCK') || '';
    const mode = url.searchParams.get('mode') || 'Add';
    const rrn = url.searchParams.get('rrn') || '0';
    const semOpts = MOCK_SEM_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html><body><form action="dplan.php" method="POST"><input type="hidden" name="SMTRCK" value="${smtrck}"><input type="hidden" name="mode" value="${mode}"><input type="hidden" name="rrn" value="${rrn}"><input type="hidden" name="SCDEG" value="4"><input type="hidden" name="SCDEGT" value="1"><input type="hidden" name="SCDSEQ" value="2"><input type="hidden" name="SCIDNO" value="99001"><input type="hidden" name="myprg" value="DPLAN"><input type="hidden" name="default" value="Fill_in"><select name="SCDCAT"><option value="51_1">MAJOR(S)</option></select><input name="SCDSEC" value="100"><select name="SCDEPT"><option value="CSCI">CSCI</option></select><select name="SCCRSN"><option value="2423.0">2423.0</option></select><select name="SCSPLN">${semOpts}</select><input name="SCNOTE" value=""><select name="SCEXCP"><option value=""></option></select><input type="submit" name="task" value="${mode === 'Add' ? 'Add Course' : 'Update Course'}"></form></body></html>`
    );
    return;
  }

  if (pathname === '/mock-noop' || pathname.startsWith('/icons2/') || pathname.startsWith('/info/tigernet/')) {
    const isCss = pathname.endsWith('.css');
    const isJs = pathname.endsWith('.js');
    res.writeHead(200, {
      'Content-Type': isCss ? 'text/css' : isJs ? 'application/javascript' : 'text/plain',
    });
    res.end('');
    return;
  }

  // Work Study beginmanage=Add mock form injection
  if (pathname.toLowerCase() === '/info/p3/ws_stuhours.php' && url.searchParams.get('task') === 'beginmanage') {
    const full = path.join(FIXTURES, 'info/p3/WS_STUHOURS.php.html');
    let body = stripExternalAssets(fs.readFileSync(full, 'utf8'));
    const formRow = `<tr bgcolor="#F5F5DC"><td colspan="6"><form id="changeform" action="WS_StuHours.php" method="post"><input type="hidden" name="task" value="endmanage"><input type="hidden" name="rrn" value="0"><input type="hidden" name="oldSPSUP" value="843"><input type="hidden" name="oldSPID" value="99001"><input type="hidden" name="oldSPDATE" value=""><input type="hidden" name="SPID" value="99001"><input type="hidden" name="SPSUP" value="843"><input type="hidden" name="SPSTSIGN" value=""><input type="hidden" name="SPFSIGN" value=""><input type="hidden" name="SPEMAIL" value=""><input type="text" id="SPDATE" name="SPDATE" value=""><input type="number" id="SPHRS" name="SPHRS" value=""><input id="submitbutton" type="submit" name="mode" value="Add"></form></td></tr>`;
    body = body.replace(/<tr class="altcol1">/, formRow + '<tr class="altcol1">');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }

  // Degree plan dynamic route by SMTRCK
  if (pathname.toLowerCase() === '/info/p3/dplan.php') {
    const smtrck = url.searchParams.get('SMTRCK') || '';
    const customPlan = mockState.undeclaredPlans.get(smtrck);
    if (customPlan) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(renderMockUndeclaredPlan(smtrck, customPlan, false));
      return;
    }
    const rel = smtrck.includes('20261012')
      ? 'info/p3/DPLAN_secondary.php.html'
      : 'info/p3/DPLAN_primary.php.html';
    sendFixture(res, rel);
    return;
  }

  // Inject any mock-created undeclared plans into DPLIST.php
  if (pathname.toLowerCase() === '/info/p3/dplist.php' && mockState.undeclaredPlans.size > 0) {
    const full = path.join(FIXTURES, 'info/p3/DPLIST.php.html');
    let body = stripExternalAssets(fs.readFileSync(full, 'utf8'));
    let extraRows = '';
    for (const [smtrck, plan] of mockState.undeclaredPlans.entries()) {
      extraRows += `<tr class="altcol2"><td><a href="DPLAN.php?SMTRCK=${smtrck}"><img src="/icons2/view.gif"></a></td><td>BS</td><td>Primary</td><td>2</td><td>12/09/2026</td><td></td><td>${plan.major}</td><td>${plan.catalogYear}</td><td></td><td>Alex Student</td></tr>`;
    }
    body = body.replace(/(<table[^>]*class="mainlist"[^>]*>[\s\S]*?)(<\/table>)/i, `$1${extraRows}$2`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }

  // Direct fixture lookup (case-insensitive fallback)
  const exact = ROUTE_MAP[pathname];
  if (exact) {
    const ct = exact.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8';
    sendFixture(res, exact, ct);
    return;
  }

  // Generic placeholder for other read-only / form routes in P4LMENU
  if (pathname.toLowerCase().startsWith('/info/p3/') && pathname.toLowerCase().endsWith('.php')) {
    const prog = url.searchParams.get('P3PROG') || path.basename(pathname, '.php');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html><head><title>Ouachita Baptist University</title>` +
        `<link rel="stylesheet" href="/websmart/v6.6/Idaho/css/screen.css"></head><body>` +
        `<div style="font-size: 16px; font-weight: bold; color: #2d104f; padding-top: 5px">${prog}</div>` +
        `<div id="page"><div id="container"><div id="contents">` +
        `<h3>Mock Legacy Page: ${pathname}</h3>` +
        `<p>This route does not have a dedicated fixture captured yet. In production, Better INFO applies the universal WebSmart theme here safely without altering form behavior.</p>` +
        `<table class="mainlist"><tr><th>Field</th><th>Sample Value</th></tr>` +
        `<tr class="altcol1"><td>Route</td><td>${pathname}</td></tr>` +
        `<tr class="altcol2"><td>P3PROG</td><td>${prog}</td></tr></table>` +
        `</div></div></div></body></html>`
    );
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`Not found in Better INFO mock server: ${pathname}`);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Better INFO local mock server listening on http://localhost:${PORT}/info/p3/P4LMENU.php`);
});
