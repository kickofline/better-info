import { render } from 'preact';
import { ClassSchedEnhancer } from '../components/ClassSchedEnhancer';
import { DashboardView } from '../components/DashboardView';
import { DegreePlanBuilder } from '../components/DegreePlanBuilder';
import { FinanceView } from '../components/FinanceView';
import { GeneralAcademicView } from '../components/GeneralAcademicView';
import { GradesTranscriptView } from '../components/GradesTranscriptView';
import { JobBoardEnhancer } from '../components/JobBoardEnhancer';
import { PoBoxView } from '../components/PoBoxView';
import { PortalPageView } from '../components/PortalPageView';
import { ProfileView } from '../components/ProfileView';
import { ScheduleView } from '../components/ScheduleView';
import { StudentDevView } from '../components/StudentDevView';
import { SubSheetView } from '../components/SubSheetView';
import { WorkStudyHoursView, WorkStudySummaryView } from '../components/WorkStudyHoursView';
import { isTrustedBridgeEvent, postToShell } from '../lib/messaging';
import { lookupPortalRoute } from '../lib/pageRegistry';
import {
  parseCampusStatus,
  parseDegreePlanDetail,
  parseDegreePlanList,
  parseFinancialInfo,
  parseGeneralAcademic,
  parseGrades,
  parseJobBoard,
  parsePreBill,
  parseStudentProfile,
  parseStudentSchedule,
  parseSubSheet,
  parseTranscript,
  parseWorkStudyHours,
  parseWorkStudySummary,
} from '../lib/parsers';
import { clearSafeFetchCache, parseHtmlDocument, safeFetchHtml } from '../lib/safety';
import {
  loadSettings,
  onSettingsChanged,
  resolveTheme,
  type BetterInfoSettings,
} from '../lib/storage';
import '../styles/tokens.css';
import '../styles/websmart.css';
import '../styles/widgets.css';
import '../styles/degree-plan.css';

const MATCHES = [
  'https://info.obu.edu/info/p3/*',
  'https://info.obu.edu/info/P3/*',
  ...(import.meta.env.DEV
    ? [
        'http://localhost:4173/info/p3/*',
        'http://127.0.0.1:4173/info/p3/*',
        'http://localhost:4173/info/P3/*',
      ]
    : []),
];

function detectPageTitle(): string {
  const meta = lookupPortalRoute(location.pathname, location.search);
  if (meta?.title) return meta.title;
  const banner = document.querySelector<HTMLElement>(
    'body > div[style*="#2d104f"], body > div[style*="rgb(45, 16, 79)"]'
  );
  if (banner?.textContent?.trim()) return banner.textContent.trim();
  const h = document.querySelector('h1, h2, h3');
  if (h?.textContent?.trim()) return h.textContent.trim();
  return document.title || 'OBU INFO';
}

export default defineContentScript({
  matches: MATCHES,
  allFrames: true,
  runAt: 'document_end',
  main() {
    const pathname = location.pathname.toLowerCase();
    // Skip top-level portal shell (handled by shell.content.tsx)
    if (pathname.endsWith('/p4lmenu.php')) return;

    let mountEl: HTMLElement | null = null;
    let isReplacedView = false;
    let isPortalSheet = false;

    const applySettings = (settings: BetterInfoSettings) => {
      const root = document.documentElement;
      root.classList.toggle('bi-active', settings.enabled);
      root.classList.toggle('bi-replaced-view', settings.enabled && isReplacedView);
      root.classList.toggle('bi-portal-sheet', settings.enabled && isPortalSheet);
      root.setAttribute('data-bi-theme', resolveTheme(settings.theme));
      root.setAttribute('data-bi-privacy', String(settings.privacyBlur));
      if (mountEl) {
        mountEl.style.display = settings.enabled ? '' : 'none';
      }
    };

    const mountPageEnhancer = async (settings: BetterInfoSettings) => {
      // CRITICAL: Never replace the OBU Login screen (which also lives at /info/p3/landingpage.php when logged out!)
      const isLoginPage =
        /\blogin\b/i.test(document.title || '') ||
        Boolean(document.querySelector('form[action*="p3login" i], input[name="password" i], input[type="password"]'));
      if (isLoginPage && pathname.endsWith('/landingpage.php')) {
        applySettings(settings);
        return;
      }

      const file = pathname.split('/').pop() || '';

      const createReplacedMount = () => {
        isReplacedView = true;
        // Wrap all existing body nodes (including bare text nodes on pages like USPSBOX.php)
        // inside #bi-stock-root so toggling "Show OBU page" hides/shows 100% of stock content cleanly.
        if (!document.getElementById('bi-stock-root')) {
          const stockWrap = document.createElement('div');
          stockWrap.id = 'bi-stock-root';
          while (document.body.firstChild) {
            stockWrap.appendChild(document.body.firstChild);
          }
          document.body.appendChild(stockWrap);
        }
        mountEl = document.createElement('div');
        mountEl.id = 'bi-page-mount';
        document.body.prepend(mountEl);
        return mountEl;
      };

      const mountPortalSheet = () => {
        isPortalSheet = true;
        mountEl = document.createElement('div');
        mountEl.id = 'bi-page-mount';
        document.body.prepend(mountEl);
        const meta = lookupPortalRoute(location.pathname, location.search);
        render(<PortalPageView meta={meta} fallbackTitle={detectPageTitle()} />, mountEl);
      };

      if (file === 'landingpage.php') {
        const target = createReplacedMount();
        render(<DashboardView sourceDoc={document} />, target);
      } else if (file === 'stusched.php') {
        const schedules = parseStudentSchedule(document);
        if (schedules.length > 0) {
          const target = createReplacedMount();
          render(<ScheduleView schedules={schedules} />, target);
        } else {
          mountPortalSheet();
        }
      } else if (file === 'p3calendar.php') {
        try {
          const html = await safeFetchHtml('/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED');
          const schedules = parseStudentSchedule(parseHtmlDocument(html));
          if (schedules.length > 0) {
            const target = createReplacedMount();
            render(<ScheduleView schedules={schedules} />, target);
          } else {
            mountPortalSheet();
          }
        } catch {
          mountPortalSheet();
        }
      } else if (file === 'dplist.php') {
        const plans = parseDegreePlanList(document);
        const target = createReplacedMount();
        render(<DegreePlanBuilder initialPlans={plans} />, target);
      } else if (file === 'dplan.php') {
        const smtrck = new URLSearchParams(location.search).get('SMTRCK') || '';
        const detail = parseDegreePlanDetail(document, smtrck);
        const target = createReplacedMount();
        render(<DegreePlanBuilder initialDetail={detail} />, target);
      } else if (file === 'grades.php') {
        const grades = parseGrades(document);
        const target = createReplacedMount();
        render(<GradesTranscriptView mode="grades" initialGrades={grades} />, target);
      } else if (file === 'sttrans.php') {
        const terms = parseTranscript(document);
        if (terms.length > 0) {
          const target = createReplacedMount();
          render(<GradesTranscriptView mode="transcript" initialTranscript={terms} />, target);
        } else {
          mountPortalSheet();
        }
      } else if (file === 'genacademic.php') {
        const academic = parseGeneralAcademic(document);
        const target = createReplacedMount();
        render(<GeneralAcademicView academic={academic} />, target);
      } else if (file === 'subsheet.php') {
        const items = parseSubSheet(document);
        const target = createReplacedMount();
        render(<SubSheetView items={items} />, target);
      } else if (file === 'stuservinfo.php') {
        const campus = parseCampusStatus(document, null, null);
        const target = createReplacedMount();
        render(<StudentDevView campus={campus} />, target);
      } else if (file === 'uspsbox.php') {
        const campus = parseCampusStatus(null, document, null);
        const issuedTo = document.querySelector('b')?.textContent?.trim() || '';
        const target = createReplacedMount();
        render(<PoBoxView campus={campus} issuedTo={issuedTo} />, target);
      } else if (file === 'stuprofile.php') {
        const profile = parseStudentProfile(document);
        const target = createReplacedMount();
        render(<ProfileView profile={profile} />, target);
      } else if (file === 'classsched.php') {
        // Non-destructive toolbar injected above OBU's live HTMX filter panel & course list
        const banner = document.querySelector<HTMLElement>("body > div[style*='#2d104f'], body > div[style*='rgb(45, 16, 79)']");
        if (banner && /class schedule/i.test(banner.textContent || '')) banner.textContent = 'Course listing';
        const container = document.querySelector('#container') || document.body;
        mountEl = document.createElement('div');
        mountEl.id = 'bi-classsched-mount';
        container.prepend(mountEl);
        render(<ClassSchedEnhancer sourceDoc={document} />, mountEl);
      } else if (file === 'fininfo.php') {
        const fin = parseFinancialInfo(document);
        const target = createReplacedMount();
        render(<FinanceView mode="fininfo" fininfo={fin} />, target);
      } else if (file === 'regbill.php') {
        const bill = parsePreBill(document);
        const target = createReplacedMount();
        render(<FinanceView mode="regbill" prebill={bill} />, target);
      } else if (file === 'jobboard.php') {
        const jobs = parseJobBoard(document);
        if (jobs.length > 0) {
          const target = createReplacedMount();
          render(<JobBoardEnhancer jobs={jobs} initialBookmarks={settings.bookmarkedJobs} />, target);
        } else {
          mountPortalSheet();
        }
      } else if (file === 'ws_stuhours.php') {
        const ws = parseWorkStudyHours(document);
        if (ws.studentName || ws.entries.length > 0 || ws.hoursPaid > 0 || ws.availableHoursToEarn > 0) {
          const target = createReplacedMount();
          render(<WorkStudyHoursView data={ws} />, target);
        } else {
          mountPortalSheet();
        }
      } else if (file === 'ws_stuhrssummary.php') {
        const sum = parseWorkStudySummary(document);
        if (sum.rows.length > 0 || sum.hoursPaid > 0) {
          const target = createReplacedMount();
          render(<WorkStudySummaryView data={sum} />, target);
        } else {
          mountPortalSheet();
        }
      } else {
        // Every remaining INFO page gets a tailored course-planner header + non-destructive .sheet frame
        mountPortalSheet();
      }

      applySettings(settings);
    };

    loadSettings().then((settings) => {
      mountPageEnhancer(settings);
      postToShell({
        source: 'better-info-frame',
        type: 'FRAME_READY',
        href: location.pathname + location.search,
        title: detectPageTitle(),
      });
    });

    onSettingsChanged(applySettings);

    window.addEventListener('message', (e: MessageEvent) => {
      if (!isTrustedBridgeEvent(e, window.parent)) return;
      if (e.data.source !== 'better-info-shell') return;
      if (e.data.type === 'SETTINGS_UPDATE') {
        applySettings(e.data.settings);
      } else if (e.data.type === 'REFRESH_DATA') {
        clearSafeFetchCache();
      }
    });
  },
});
