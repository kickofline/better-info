import type { DegreePlanSandboxState } from './parsers/types';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface BetterInfoSettings {
  enabled: boolean;
  theme: ThemeMode;
  privacyBlur: boolean;
  sidebarCollapsed: boolean;
  pinnedHrefs: string[];
  bookmarkedJobs: string[];
}

export const DEFAULT_SETTINGS: BetterInfoSettings = {
  enabled: true,
  theme: 'system',
  privacyBlur: false,
  sidebarCollapsed: false,
  pinnedHrefs: [
    '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE',
    '/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED',
    '/info/p3/DPLIST.php?P3PROG=STU_DPLIST',
    '/info/p3/CLASSSCHED.php?P3PROG=STU_CLASSSCHED',
    '/info/p3/GRADES.php?P3PROG=GRADES',
    '/info/p3/STTRANS.php?P3PROG=STU_STTRANS',
  ],
  bookmarkedJobs: [],
};

const SETTINGS_KEY = 'better-info:settings:v1';
const SANDBOX_PREFIX = 'better-info:sandbox:v1:';

function hasExtensionStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function loadSettings(): Promise<BetterInfoSettings> {
  if (hasExtensionStorage()) {
    try {
      const result = await chrome.storage.local.get(SETTINGS_KEY);
      const saved = result[SETTINGS_KEY] as Partial<BetterInfoSettings> | undefined;
      return { ...DEFAULT_SETTINGS, ...(saved || {}) };
    } catch {
      // Fall back to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<BetterInfoSettings>) };
  } catch {
    // Ignore
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(patch: Partial<BetterInfoSettings>): Promise<BetterInfoSettings> {
  const current = await loadSettings();
  const next: BetterInfoSettings = { ...current, ...patch };
  if (hasExtensionStorage()) {
    try {
      await chrome.storage.local.set({ [SETTINGS_KEY]: next });
    } catch {
      // Ignore
    }
  }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function onSettingsChanged(cb: (settings: BetterInfoSettings) => void): () => void {
  const listeners: Array<() => void> = [];

  if (hasExtensionStorage() && chrome.storage.onChanged) {
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[SETTINGS_KEY]?.newValue) {
        cb({ ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue as Partial<BetterInfoSettings>) });
      }
    };
    chrome.storage.onChanged.addListener(handler);
    listeners.push(() => chrome.storage.onChanged.removeListener(handler));
  }

  const winHandler = (e: StorageEvent) => {
    if (e.key === SETTINGS_KEY && e.newValue) {
      try {
        cb({ ...DEFAULT_SETTINGS, ...(JSON.parse(e.newValue) as Partial<BetterInfoSettings>) });
      } catch {
        // Ignore
      }
    }
  };
  window.addEventListener('storage', winHandler);
  listeners.push(() => window.removeEventListener('storage', winHandler));

  return () => {
    for (const off of listeners) off();
  };
}

export async function loadSandbox(planKey: string): Promise<DegreePlanSandboxState | null> {
  const key = SANDBOX_PREFIX + planKey;
  if (hasExtensionStorage()) {
    try {
      const res = await chrome.storage.local.get(key);
      if (res[key]) return res[key] as DegreePlanSandboxState;
    } catch {
      // Fallback
    }
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as DegreePlanSandboxState) : null;
  } catch {
    return null;
  }
}

export async function saveSandbox(planKey: string, state: DegreePlanSandboxState): Promise<void> {
  const key = SANDBOX_PREFIX + planKey;
  if (hasExtensionStorage()) {
    try {
      await chrome.storage.local.set({ [key]: state });
    } catch {
      // Fallback
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

export async function clearSandbox(planKey: string): Promise<void> {
  const key = SANDBOX_PREFIX + planKey;
  if (hasExtensionStorage()) {
    try {
      await chrome.storage.local.remove(key);
    } catch {
      // Fallback
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
