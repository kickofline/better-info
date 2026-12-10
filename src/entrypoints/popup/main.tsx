import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type BetterInfoSettings,
  type ThemeMode,
} from '../../lib/storage';

function PopupApp() {
  const [settings, setSettings] = useState<BetterInfoSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  const update = async (patch: Partial<BetterInfoSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
  };

  return (
    <main class="pop">
      <header>
        <h1>Better INFO</h1>
        <p class="pop-sub">{settings.enabled ? 'On for info.obu.edu' : "Off. You'll see OBU's own layout."}</p>
      </header>

      <ul class="pop-list">
        <li>
          <label class="pop-row">
            <span>Use Better INFO</span>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => update({ enabled: (e.target as HTMLInputElement).checked })}
            />
          </label>
        </li>
        <li>
          <label class="pop-row">
            <span>
              Privacy blur
              <span class="pop-hint">Blurs GPA, balances, and IDs until you hover</span>
            </span>
            <input
              type="checkbox"
              checked={settings.privacyBlur}
              onChange={(e) => update({ privacyBlur: (e.target as HTMLInputElement).checked })}
            />
          </label>
        </li>
        <li>
          <label class="pop-row">
            <span>Theme</span>
            <select
              value={settings.theme}
              onChange={(e) => update({ theme: (e.target as HTMLSelectElement).value as ThemeMode })}
            >
              <option value="system">Auto</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </li>
      </ul>

      <a class="pop-open" href="https://info.obu.edu" target="_blank" rel="noopener noreferrer">
        Open INFO
      </a>
      <p class="pop-foot">Read-only. Better INFO never submits a form for you.</p>
    </main>
  );
}

render(<PopupApp />, document.getElementById('app')!);
