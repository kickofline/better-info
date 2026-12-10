import { render } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { ShellApp } from '../components/ShellApp';
import { isTrustedBridgeEvent, postToFrame } from '../lib/messaging';
import { parsePortalMenu } from '../lib/parsers';
import { clearSafeFetchCache, sanitizeReadOnlyRoute } from '../lib/safety';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  onSettingsChanged,
  resolveTheme,
  saveSettings,
  type BetterInfoSettings,
} from '../lib/storage';
import '../styles/tokens.css';
import '../styles/shell.css';

const MATCHES = [
  'https://info.obu.edu/info/p3/P4LMENU.php*',
  'https://info.obu.edu/info/p3/p4lmenu.php*',
  ...(import.meta.env.DEV
    ? [
        'http://localhost:4173/info/p3/P4LMENU.php*',
        'http://127.0.0.1:4173/info/p3/P4LMENU.php*',
        'http://localhost:4173/',
      ]
    : []),
];

function applyRootAttrs(settings: BetterInfoSettings) {
  const root = document.documentElement;
  root.classList.toggle('bi-shell-active', settings.enabled);
  root.setAttribute('data-bi-theme', resolveTheme(settings.theme));
  root.setAttribute('data-bi-privacy', String(settings.privacyBlur));
  root.setAttribute('data-bi-sidebar-collapsed', String(settings.sidebarCollapsed));
}

function readRouteFromHash(): string | null {
  const hash = location.hash || '';
  const m = hash.match(/^#route=(.+)$/);
  if (!m) return null;
  try {
    return sanitizeReadOnlyRoute(decodeURIComponent(m[1]), location.origin);
  } catch {
    return null;
  }
}

export default defineContentScript({
  matches: MATCHES,
  runAt: 'document_end',
  main() {
    if (window.self !== window.top) return;

    const parsedMenu = parsePortalMenu(document);
    const foundIframe = document.querySelector<HTMLIFrameElement>('iframe#I-WORK');
    const pageEl = document.querySelector<HTMLElement>('#page') || document.body;
    if (!foundIframe) return;
    const iframe: HTMLIFrameElement = foundIframe;

    // Mount shell UI as a sibling before #content so #I-WORK is NEVER reparented or reloaded
    const mount = document.createElement('div');
    mount.id = 'bi-shell-root';
    pageEl.prepend(mount);

    function ShellContainer() {
      const [settings, setSettings] = useState<BetterInfoSettings>(DEFAULT_SETTINGS);
      const [activeHref, setActiveHref] = useState<string>(
        readRouteFromHash() || '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE'
      );
      const [activeTitle, setActiveTitle] = useState<string>('Dashboard');

      const navigate = useCallback((rawHref: string, title?: string, fromFrameMessage = false) => {
        const safeReadOnly = sanitizeReadOnlyRoute(rawHref, location.origin);
        const knownMenuLink = parsedMenu.allLinks.find(
          (l) => l.href.toLowerCase() === rawHref.toLowerCase()
        );
        if (fromFrameMessage && !safeReadOnly && !knownMenuLink) return;

        // Allow user-clicked menu links to open any same-origin INFO page, but only persist safe read-only routes to hash
        let targetHref = safeReadOnly || knownMenuLink?.href || rawHref;
        try {
          const parsed = new URL(targetHref, location.origin);
          if (parsed.origin !== location.origin) return;
          targetHref = parsed.pathname + parsed.search;
        } catch {
          return;
        }

        iframe.src = targetHref;
        setActiveHref(targetHref);
        if (title) {
          setActiveTitle(title);
        } else {
          const match = parsedMenu.allLinks.find((l) =>
            l.href.toLowerCase().includes(targetHref.toLowerCase().split('?')[0])
          );
          if (match) setActiveTitle(match.text);
        }

        if (safeReadOnly) {
          history.replaceState(null, '', `#route=${encodeURIComponent(safeReadOnly)}`);
        } else {
          history.replaceState(null, '', location.pathname + location.search);
        }
      }, []);

      useEffect(() => {
        loadSettings().then((s) => {
          setSettings(s);
          applyRootAttrs(s);
          postToFrame(iframe, { source: 'better-info-shell', type: 'SETTINGS_UPDATE', settings: s });
        });

        const initialRoute = readRouteFromHash();
        if (initialRoute) {
          iframe.src = initialRoute;
          const match = parsedMenu.allLinks.find((l) => l.href.toLowerCase() === initialRoute.toLowerCase());
          if (match) setActiveTitle(match.text);
        }

        const offStorage = onSettingsChanged((next) => {
          setSettings(next);
          applyRootAttrs(next);
          postToFrame(iframe, { source: 'better-info-shell', type: 'SETTINGS_UPDATE', settings: next });
        });

        const onMsg = (e: MessageEvent) => {
          if (!isTrustedBridgeEvent(e, iframe.contentWindow)) return;
          const msg = e.data;
          if (msg.source !== 'better-info-frame') return;
          if (msg.type === 'FRAME_READY') {
            setActiveHref(msg.href);
            if (msg.title) setActiveTitle(msg.title);
            const safeHash = sanitizeReadOnlyRoute(msg.href, location.origin);
            if (safeHash) {
              history.replaceState(null, '', `#route=${encodeURIComponent(safeHash)}`);
            } else {
              history.replaceState(null, '', location.pathname + location.search);
            }
            loadSettings().then((s) =>
              postToFrame(iframe, { source: 'better-info-shell', type: 'SETTINGS_UPDATE', settings: s })
            );
          } else if (msg.type === 'NAVIGATE_REQUEST') {
            navigate(msg.href, undefined, true);
          }
        };

        window.addEventListener('message', onMsg);
        return () => {
          offStorage();
          window.removeEventListener('message', onMsg);
        };
      }, [navigate]);

      const handleUpdateSettings = async (patch: Partial<BetterInfoSettings>) => {
        const next = await saveSettings(patch);
        setSettings(next);
        applyRootAttrs(next);
        postToFrame(iframe, { source: 'better-info-shell', type: 'SETTINGS_UPDATE', settings: next });
      };

      const handleRefresh = () => {
        clearSafeFetchCache();
        postToFrame(iframe, { source: 'better-info-shell', type: 'REFRESH_DATA' });
        // Navigate only via a validated read-only GET route, never call location.reload() on a POST response
        const safeCurrent = sanitizeReadOnlyRoute(activeHref, location.origin);
        if (safeCurrent) {
          iframe.src = safeCurrent;
        }
      };

      const handleLogout = () => {
        clearSafeFetchCache();
        const submitBtn = document.querySelector<HTMLInputElement>(
          'form.formlogout input[type="submit"], form.formlogout button[type="submit"]'
        );
        if (submitBtn) {
          submitBtn.click();
        }
      };

      return (
        <ShellApp
          studentName={parsedMenu.studentName}
          groups={parsedMenu.groups}
          allLinks={parsedMenu.allLinks}
          activeHref={activeHref}
          activeTitle={activeTitle}
          settings={settings}
          onNavigate={navigate}
          onUpdateSettings={handleUpdateSettings}
          onRefreshData={handleRefresh}
          onLogout={handleLogout}
        />
      );
    }

    render(<ShellContainer />, mount);
  },
});
