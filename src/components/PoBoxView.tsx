import { useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import type { CampusStatus } from '../lib/parsers/types';

export function PoBoxView({ campus, issuedTo }: { campus: CampusStatus; issuedTo: string }) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const comboText = campus.poBoxCombination.join(' - ');
  const copyCombo = () => {
    if (!comboText) return;
    navigator.clipboard?.writeText(comboText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const steps = [
    { turn: 'Turn left at least 4 times and stop at', stop: campus.poBoxCombination[0] },
    { turn: 'Turn right, passing the first number once, and stop at', stop: campus.poBoxCombination[1] },
    { turn: 'Turn left and stop at', stop: campus.poBoxCombination[2] },
    { turn: 'Turn right and pull open.', stop: null },
  ];

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Post office box</h1>
          <p class="bi-page-sub">
            {issuedTo ? `Issued to ${issuedTo}` : 'Campus mailroom box and combination'}
          </p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE')}>
            My profile
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-grid-2">
        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>OBU box number</span>
            {copied && <span class="bi-ok">Copied</span>}
          </h2>
          <div class="bi-stat-value bi-sensitive" style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>
            {campus.poBoxNumber ? `Box #${campus.poBoxNumber}` : 'Not assigned'}
          </div>
          {campus.poBoxCombination.length > 0 && (
            <div class="bi-actions-row">
              <button
                type="button"
                class="bi-btn bi-btn-primary"
                onClick={() => setRevealed((v) => !v)}
              >
                {revealed ? 'Hide combination' : 'Reveal combination'}
              </button>
              {revealed && (
                <button type="button" class="bi-btn" onClick={copyCombo}>
                  Copy numbers
                </button>
              )}
            </div>
          )}
          <p class="bi-muted bi-small" style={{ marginTop: '1rem', marginBottom: 0 }}>
            To lock, close the door and spin the dial. Ask at the campus post office window if you need the name of your box partner.
          </p>
        </section>

        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>Opening instructions</span>
            <span class={revealed && comboText ? 'bi-muted bi-sensitive' : 'bi-muted'}>
              {revealed && comboText ? comboText : 'Hidden'}
            </span>
          </h2>
          <ol class="bi-pobox-steps">
            {steps.map((s, i) => (
              <li key={i}>
                <span>{s.turn}</span>
                {s.stop !== null && (
                  <strong class="bi-mono bi-sensitive" style={{ marginLeft: '0.375rem' }}>
                    {revealed ? s.stop : '••'}
                  </strong>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
