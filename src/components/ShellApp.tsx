import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { MenuGroup, MenuLink } from '../lib/parsers/types';
import type { BetterInfoSettings, ThemeMode } from '../lib/storage';
import { sentenceCase } from '../lib/text';

interface ShellAppProps {
  studentName: string;
  groups: MenuGroup[];
  allLinks: MenuLink[];
  activeHref: string;
  activeTitle: string;
  settings: BetterInfoSettings;
  onNavigate: (href: string, title?: string) => void;
  onUpdateSettings: (patch: Partial<BetterInfoSettings>) => void;
  onRefreshData: () => void;
  onLogout: () => void;
}

const PRIORITY_GROUPS = ['Academic', 'My Campus', 'Financial', 'Student Development', 'My Info', 'Forms', 'My Accounts'];
const THEMES: Array<{ mode: ThemeMode; label: string }> = [
  { mode: 'system', label: 'Auto' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];
const DASHBOARD_HREF = '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE';

export function ShellApp({
  studentName,
  groups,
  allLinks,
  activeHref,
  activeTitle,
  settings,
  onNavigate,
  onUpdateSettings,
  onRefreshData,
  onLogout,
}: ShellAppProps) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDetailsElement>(null);

  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      const ia = PRIORITY_GROUPS.indexOf(a.name);
      const ib = PRIORITY_GROUPS.indexOf(b.name);
      const ra = ia === -1 ? 99 : ia;
      const rb = ib === -1 ? 99 : ib;
      return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
    });
  }, [groups]);

  const pinnedItems = useMemo(() => {
    const map = new Map(allLinks.map((l) => [l.href, l]));
    return settings.pinnedHrefs.map((h) => map.get(h)).filter((x): x is MenuLink => Boolean(x));
  }, [allLinks, settings.pinnedHrefs]);

  const paletteResults = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return [...pinnedItems, ...allLinks.filter((l) => !settings.pinnedHrefs.includes(l.href))].slice(0, 18);
    return allLinks
      .filter((l) => `${l.text} ${l.group} ${l.prog}`.toLowerCase().includes(q))
      .slice(0, 18);
  }, [allLinks, pinnedItems, paletteQuery, settings.pinnedHrefs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        setPaletteQuery('');
        setSelectedIdx(0);
      } else if (e.key === 'Escape') {
        if (paletteOpen) setPaletteOpen(false);
        if (moreRef.current?.open) moreRef.current.open = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen]);

  // Close the More menu on any click outside it.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const el = moreRef.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [paletteOpen]);

  const togglePin = (href: string) => {
    const exists = settings.pinnedHrefs.includes(href);
    const next = exists ? settings.pinnedHrefs.filter((h) => h !== href) : [...settings.pinnedHrefs, href];
    onUpdateSettings({ pinnedHrefs: next });
  };

  const handleSelectLink = (link: MenuLink) => {
    onNavigate(link.href, link.text);
    setPaletteOpen(false);
    setMobileOpen(false);
  };

  const closeMore = () => {
    if (moreRef.current) moreRef.current.open = false;
  };

  if (!settings.enabled) {
    return (
      <button
        type="button"
        class="bi-restore-chip"
        onClick={() => onUpdateSettings({ enabled: true })}
        title="Switch back to the Better INFO layout. Your current page stays open."
      >
        Use Better INFO
      </button>
    );
  }

  const isHrefActive = (href: string) => {
    const norm = (s: string) => s.toLowerCase().replace(/^https?:\/\/[^/]+/, '');
    return norm(activeHref).includes(norm(href).split('?')[0]);
  };

  const navRow = (item: MenuLink, inPinned: boolean) => {
    const pinned = settings.pinnedHrefs.includes(item.href);
    const active = isHrefActive(item.href);
    return (
      <li key={`${inPinned ? 'pin-' : ''}${item.href}${item.text}`} class={`bi-nav-row${active ? ' is-active' : ''}`}>
        <button
          type="button"
          class="bi-nav-item"
          aria-current={active ? 'page' : undefined}
          onClick={() => handleSelectLink(item)}
        >
          {sentenceCase(item.text)}
        </button>
        <button
          type="button"
          class={`bi-pin-btn${pinned ? ' is-pinned' : ''}`}
          onClick={() => togglePin(item.href)}
          aria-pressed={pinned}
          aria-label={`${pinned ? 'Unpin' : 'Pin'} ${sentenceCase(item.text)}`}
        >
          {pinned ? 'Unpin' : 'Pin'}
        </button>
      </li>
    );
  };

  const sidebarHidden = settings.sidebarCollapsed;

  return (
    <>
      <aside
        class={`bi-shell-sidebar${sidebarHidden ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
        aria-label="INFO pages"
      >
        <div class="bi-sidebar-brand">
          <button
            type="button"
            class="bi-brand-mark"
            onClick={() => {
              onNavigate(DASHBOARD_HREF, 'Dashboard');
              setMobileOpen(false);
            }}
          >
            <span class="bi-brand-title">Ouachita INFO</span>
            <span class="bi-brand-sub bi-sensitive">{studentName}</span>
          </button>
        </div>

        <div class="bi-sidebar-search">
          <button
            type="button"
            class="bi-cmd-trigger"
            onClick={() => {
              setPaletteOpen(true);
              setPaletteQuery('');
              setSelectedIdx(0);
            }}
          >
            <span>Jump to page</span>
            <kbd class="bi-kbd">Ctrl K</kbd>
          </button>
        </div>

        <nav class="bi-sidebar-nav" aria-label="INFO menu">
          {pinnedItems.length > 0 && (
            <section class="bi-nav-section">
              <h2 class="bi-nav-section-header is-static">Pinned</h2>
              <ul class="bi-nav-list">{pinnedItems.map((item) => navRow(item, true))}</ul>
            </section>
          )}

          {sortedGroups.map((group) => {
            const collapsed = Boolean(collapsedGroups[group.name]);
            return (
              <section key={group.name} class="bi-nav-section">
                <h2 class="bi-nav-section-header">
                  <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={() => setCollapsedGroups((prev) => ({ ...prev, [group.name]: !prev[group.name] }))}
                  >
                    <span>{sentenceCase(group.name)}</span>
                    <span class="bi-chevron" aria-hidden="true" />
                  </button>
                </h2>
                {!collapsed && <ul class="bi-nav-list">{group.items.map((item) => navRow(item, false))}</ul>}
              </section>
            );
          })}
        </nav>

        <div class="bi-sidebar-footer">Better INFO</div>
      </aside>

      {mobileOpen && <div class="bi-scrim" onClick={() => setMobileOpen(false)} />}

      <header class="bi-topbar">
        <div class="bi-topbar-left">
          <button
            type="button"
            class="bi-quiet-btn bi-menu-btn"
            onClick={() => {
              if (window.matchMedia('(max-width: 820px)').matches) setMobileOpen((v) => !v);
              else onUpdateSettings({ sidebarCollapsed: !settings.sidebarCollapsed });
            }}
            aria-label={sidebarHidden ? 'Show menu' : 'Hide menu'}
          >
            Menu
          </button>
          <h1 class="bi-page-crumb">{sentenceCase(activeTitle || 'Dashboard')}</h1>
        </div>

        <div class="bi-topbar-actions">
          <button
            type="button"
            class="bi-shell-btn"
            onClick={() => onUpdateSettings({ enabled: false })}
            title="Show OBU's own layout. Your current page and anything typed into it stay put."
          >
            Original INFO
          </button>
          <details class="bi-more" ref={moreRef}>
            <summary>More</summary>
            <div class="bi-more-menu">
              <div class="bi-more-group">
                <span class="bi-more-label">Theme</span>
                <div class="bi-seg" role="group" aria-label="Theme">
                  {THEMES.map((t) => (
                    <button
                      key={t.mode}
                      type="button"
                      aria-pressed={settings.theme === t.mode}
                      onClick={() => onUpdateSettings({ theme: t.mode })}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                aria-pressed={settings.privacyBlur}
                onClick={() => onUpdateSettings({ privacyBlur: !settings.privacyBlur })}
              >
                <span>Privacy blur</span>
                <span class="bi-more-state">{settings.privacyBlur ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  closeMore();
                  onRefreshData();
                }}
              >
                Refresh page
              </button>
              <hr />
              <button
                type="button"
                class="is-danger"
                onClick={() => {
                  closeMore();
                  onLogout();
                }}
              >
                Log out
              </button>
            </div>
          </details>
        </div>
      </header>

      {paletteOpen && (
        <div
          class="bi-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPaletteOpen(false);
          }}
        >
          <div class="bi-palette" role="dialog" aria-label="Jump to an INFO page">
            <input
              ref={inputRef}
              class="bi-palette-input"
              type="text"
              placeholder="Search pages, like transcript or balance"
              value={paletteQuery}
              onInput={(e) => {
                setPaletteQuery((e.target as HTMLInputElement).value);
                setSelectedIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSelectedIdx((i) => Math.min(paletteResults.length - 1, i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSelectedIdx((i) => Math.max(0, i - 1));
                } else if (e.key === 'Enter' && paletteResults[selectedIdx]) {
                  e.preventDefault();
                  handleSelectLink(paletteResults[selectedIdx]);
                }
              }}
            />
            <div class="bi-palette-list">
              {paletteResults.length === 0 ? (
                <p class="bi-palette-empty">No pages match "{paletteQuery.trim()}".</p>
              ) : (
                paletteResults.map((item, idx) => (
                  <button
                    key={item.href + item.text}
                    type="button"
                    class={`bi-palette-row${idx === selectedIdx ? ' is-selected' : ''}`}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => handleSelectLink(item)}
                  >
                    <span>{sentenceCase(item.text)}</span>
                    <span class="bi-palette-group">{sentenceCase(item.group)}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
