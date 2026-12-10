import { useState } from 'preact/hooks';
import { postToShell } from '../lib/messaging';
import type { StudentProfile } from '../lib/parsers/types';

export function ProfileView({ profile }: { profile: StudentProfile }) {
  const [revealWifi, setRevealWifi] = useState(false);
  const [copied, setCopied] = useState('');
  const [showRaw, setShowRaw] = useState(false);

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  const nav = (href: string) => {
    postToShell({ source: 'better-info-frame', type: 'NAVIGATE_REQUEST', href });
  };

  const copy = (label: string, val: string) => {
    navigator.clipboard?.writeText(val);
    setCopied(label);
    setTimeout(() => setCopied(''), 1800);
  };

  const identityRows: Array<{ label: string; value: string; sensitive?: boolean }> = [
    { label: 'Legal name', value: profile.fullName, sensitive: true },
    { label: 'Preferred name', value: profile.preferredName, sensitive: true },
    { label: 'Email', value: profile.email, sensitive: true },
    { label: 'Campus phone', value: profile.campusPhone, sensitive: true },
    { label: 'OBU box', value: profile.obuBox ? `Box #${profile.obuBox}` : '', sensitive: true },
    { label: 'Mailing address', value: profile.mailingAddress, sensitive: true },
    ...profile.extraFields.map((f) => ({ label: f.label, value: f.value, sensitive: true })),
  ].filter((r) => r.value);

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">My profile</h1>
          <p class="bi-page-sub">Student contact, family, and campus network details on file.</p>
        </div>
        <div class="bi-actions-row">
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/W_STUADDR.php?P3PROG=STU_W_STUADDR')}>
            Change address
          </button>
          <button type="button" class="bi-btn" onClick={() => nav('/info/p3/SINDRC.php?P3PROG=STU_SINDRC')}>
            Directory preferences
          </button>
          <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
            {showRaw ? 'Hide OBU page' : 'Show OBU page'}
          </button>
        </div>
      </div>

      <div class="bi-grid-2">
        <section class="bi-card">
          <h2 class="bi-card-title">
            <span>Student details</span>
            <span class="bi-muted">Registrar record</span>
          </h2>
          <dl class="bi-dl">
            {identityRows.map((row) => (
              <div key={row.label} class="bi-dl-row">
                <dt>{row.label}</dt>
                <dd class={row.sensitive ? 'bi-sensitive' : ''}>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div class="bi-stack">
          <section class="bi-card">
            <h2 class="bi-card-title">
              <span>Residence and Wi-Fi</span>
              {copied && <span class="bi-ok">Copied {copied}</span>}
            </h2>
            <dl class="bi-dl">
              {profile.residenceHall && (
                <div class="bi-dl-row">
                  <dt>Residence hall</dt>
                  <dd class="bi-sensitive">{profile.residenceHall}</dd>
                </div>
              )}
              {profile.wifiName && (
                <div class="bi-dl-row">
                  <dt>In-room Wi-Fi</dt>
                  <dd>{profile.wifiName}</dd>
                </div>
              )}
              {profile.wifiPassphrase && (
                <div class="bi-dl-row">
                  <dt>Passphrase</dt>
                  <dd>
                    <div class="bi-actions-row">
                      <code class="bi-mono bi-sensitive">
                        {revealWifi ? profile.wifiPassphrase : '••••••••••••'}
                      </code>
                      <button
                        type="button"
                        class="bi-btn bi-btn-sm"
                        onClick={() => setRevealWifi((v) => !v)}
                      >
                        {revealWifi ? 'Hide' : 'Show'}
                      </button>
                      <button
                        type="button"
                        class="bi-btn bi-btn-sm"
                        onClick={() => copy('passphrase', profile.wifiPassphrase)}
                      >
                        Copy
                      </button>
                    </div>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {profile.contacts.map((c, idx) => (
            <section key={`${c.role}-${idx}`} class="bi-card">
              <h2 class="bi-card-title">
                <span>{c.role}</span>
                {c.relation && <span class="bi-muted">{c.relation}</span>}
              </h2>
              <dl class="bi-dl">
                {c.name && (
                  <div class="bi-dl-row">
                    <dt>Name</dt>
                    <dd class="bi-sensitive">{c.name}</dd>
                  </div>
                )}
                {c.address && (
                  <div class="bi-dl-row">
                    <dt>Address</dt>
                    <dd class="bi-sensitive">{c.address}</dd>
                  </div>
                )}
                {c.phone && (
                  <div class="bi-dl-row">
                    <dt>Phone</dt>
                    <dd class="bi-sensitive">{c.phone}</dd>
                  </div>
                )}
                {c.email && (
                  <div class="bi-dl-row">
                    <dt>Email</dt>
                    <dd class="bi-sensitive">{c.email}</dd>
                  </div>
                )}
                {c.fields.map((f, fi) => (
                  <div key={`${f.label}-${fi}`} class="bi-dl-row">
                    <dt>{f.label}</dt>
                    <dd class="bi-sensitive">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
