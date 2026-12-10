import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  finishDegreePlanWizard,
  setWizardCatalogYear,
  setWizardDegreeType,
  setWizardMajor1,
  setWizardMajor2,
  setWizardMinor1,
  setWizardWantsMajor2,
  setWizardWantsMinor1,
  startDegreePlanWizard,
  type WizardOption,
  type WizardState,
} from '../../lib/degreePlanApi';
import type { DegreePlanDetail } from '../../lib/parsers/types';
import { Layer } from './Dialog';
import { titleCase } from './model';

interface NewPlanDialogProps {
  inProgressCodes: Set<string>;
  onCreated: (smtrck: string, detail: DegreePlanDetail) => Promise<void> | void;
  onClose: () => void;
}

export function NewPlanDialog({ inProgressCodes, onCreated, onClose }: NewPlanDialogProps) {
  const [state, setState] = useState<WizardState | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const run = async (step: () => Promise<WizardState>) => {
    setBusy(true);
    setError('');
    try {
      setState(await step());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void run(startDegreePlanWizard);
  }, []);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const { smtrck, detail } = await finishDegreePlanWizard(inProgressCodes);
      await onCreated(smtrck, detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const s = state;
  const showMajor1 = Boolean(s?.degreeType);
  const showWants2 = Boolean(s?.selectedMajor1);
  const showMajor2 = s?.wantsMajor2 === 'Y';
  const showWantsMinor = Boolean(s && (s.wantsMajor2 === 'N' || s.selectedMajor2));
  const showMinor = s?.wantsMinor1 === 'Y';

  return (
    <Layer
      title="New draft plan"
      sub="Creates an undeclared draft plan in INFO for trying another major or minor. It is never sent to your advisor."
      size="md"
      busy={busy}
      onClose={onClose}
      footer={
        <div class="bi-dpb-layer-actions">
          <button type="button" class="bi-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" class="bi-btn bi-btn-primary" disabled={busy || !s?.canFinish} onClick={() => void create()}>
            {busy && s?.canFinish ? 'Creating' : 'Create draft plan'}
          </button>
        </div>
      }
    >
      {!s && busy && <p class="bi-dpb-empty">Opening the plan builder in INFO.</p>}
      {error && (
        <div class="bi-callout" data-tone="bad">
          <p>INFO didn't accept that step. {error}</p>
          {!s && (
            <p>
              <button type="button" class="bi-btn bi-btn-sm" onClick={() => void run(startDegreePlanWizard)}>
                Try again
              </button>
            </p>
          )}
        </div>
      )}

      {s && (
        <ol class="bi-dpb-steps" aria-busy={busy}>
          <li>
            <label class="bi-dpb-step-label" for="dpb-wiz-year">
              Catalog year
            </label>
            <select
              id="dpb-wiz-year"
              class="bi-input"
              value={s.selectedCatalogYear}
              disabled={busy}
              data-autofocus
              onChange={(e) => {
                const v = (e.currentTarget as HTMLSelectElement).value;
                void run(() => setWizardCatalogYear(s, v));
              }}
            >
              {s.catalogYears.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </li>

          <li>
            <span class="bi-dpb-step-label">Degree</span>
            <Choice
              name="dpb-wiz-degt"
              value={s.degreeType}
              disabled={busy}
              options={[
                ['1', 'First degree'],
                ['2', 'Second degree'],
              ]}
              onPick={(v) => void run(() => setWizardDegreeType(v as '1' | '2'))}
            />
          </li>

          {showMajor1 && (
            <li>
              <span class="bi-dpb-step-label">Major</span>
              <OptionPicker
                label="Major"
                options={s.majors1}
                selected={s.selectedMajor1}
                disabled={busy}
                onPick={(v) => void run(() => setWizardMajor1(v))}
              />
            </li>
          )}

          {showWants2 && (
            <li>
              <span class="bi-dpb-step-label">Second major</span>
              <Choice
                name="dpb-wiz-maj2"
                value={s.wantsMajor2}
                disabled={busy}
                options={[
                  ['N', 'No'],
                  ['Y', 'Yes'],
                ]}
                onPick={(v) => void run(() => setWizardWantsMajor2(v as 'Y' | 'N'))}
              />
              {showMajor2 && (
                <OptionPicker
                  label="Second major"
                  options={s.majors2}
                  selected={s.selectedMajor2}
                  disabled={busy}
                  onPick={(v) => void run(() => setWizardMajor2(v))}
                />
              )}
            </li>
          )}

          {showWantsMinor && (
            <li>
              <span class="bi-dpb-step-label">Minor</span>
              <Choice
                name="dpb-wiz-min"
                value={s.wantsMinor1}
                disabled={busy}
                options={[
                  ['N', 'No'],
                  ['Y', 'Yes'],
                ]}
                onPick={(v) => void run(() => setWizardWantsMinor1(v as 'Y' | 'N'))}
              />
              {showMinor && (
                <OptionPicker
                  label="Minor"
                  options={s.minors1}
                  selected={s.selectedMinor1}
                  disabled={busy}
                  onPick={(v) => void run(() => setWizardMinor1(v))}
                />
              )}
            </li>
          )}
        </ol>
      )}
      {s?.canFinish && !error && <p class="bi-state ok">Ready to create.</p>}
    </Layer>
  );
}

function Choice({
  name,
  value,
  options,
  disabled,
  onPick,
}: {
  name: string;
  value: string;
  options: Array<[string, string]>;
  disabled: boolean;
  onPick: (v: string) => void;
}) {
  return (
    <div class="bi-dpb-choice" role="radiogroup">
      {options.map(([v, label]) => (
        <label key={v} class={`bi-chip${value === v ? ' is-active' : ''}`}>
          <input
            type="radio"
            class="bi-sr"
            name={name}
            value={v}
            checked={value === v}
            disabled={disabled}
            onChange={() => onPick(v)}
          />
          {label}
        </label>
      ))}
    </div>
  );
}

function OptionPicker({
  label,
  options,
  selected,
  disabled,
  onPick,
}: {
  label: string;
  options: WizardOption[];
  selected: string;
  disabled: boolean;
  onPick: (v: string) => void;
}) {
  const [query, setQuery] = useState('');
  const current = options.find((o) => o.value === selected);
  const [open, setOpen] = useState(!current);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  if (current && !open) {
    return (
      <div class="bi-dpb-picked-opt">
        <span>{titleCase(current.label)}</span>
        <button type="button" class="bi-btn bi-btn-quiet bi-btn-sm" disabled={disabled} onClick={() => setOpen(true)}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div class="bi-dpb-picker">
      <input
        type="search"
        class="bi-input"
        placeholder={`Search ${options.length} options`}
        aria-label={`Search ${label.toLowerCase()} options`}
        value={query}
        disabled={disabled}
        onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
      />
      <ul class="bi-dpb-picker-list" role="listbox" aria-label={label}>
        {matches.length === 0 && <li class="bi-dpb-empty">Nothing matches.</li>}
        {matches.map((o) => (
          <li key={o.value}>
            <button
              type="button"
              role="option"
              aria-selected={o.value === selected}
              class={`bi-dpb-picker-opt${o.value === selected ? ' is-selected' : ''}`}
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                setQuery('');
                onPick(o.value);
              }}
            >
              {titleCase(o.label)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
