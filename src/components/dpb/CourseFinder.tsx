import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatPrereqExpr, searchCatalogCourses, type CatalogCourse, type CatalogIndex } from '../../lib/catalog';
import type { SandboxCustomCourse } from '../../lib/parsers/types';
import { Layer } from './Dialog';
import { fmtHrs, offeredLabel, sectionLabel } from './model';

export interface FinderAddRequest {
  course: Omit<SandboxCustomCourse, 'id'>;
  dept: string;
  courseNum: string;
  note: string;
}

interface CourseFinderProps {
  catalog: CatalogIndex | null;
  catalogStatus: 'loading' | 'ready' | 'error';
  catalogYear: string;
  termOptions: string[];
  sections: string[];
  /** Codes already on the plan, to flag repeats. */
  onPlan: Map<string, string>;
  /** Set when the active plan is an INFO draft that accepts new courses. */
  canAddToObu: boolean;
  targetLabel: string;
  /** Optional pre-selected section & term when filling a "Choose a course" slot. */
  initialSection?: string;
  initialTerm?: string;
  slotLabel?: string;
  onAddSandbox: (req: FinderAddRequest) => void;
  onAddObu: (req: FinderAddRequest) => Promise<void>;
  onClose: () => void;
}

function levelFor(num: string): string {
  return num.startsWith('4') ? 'Senior' : num.startsWith('3') ? 'Junior' : num.startsWith('2') ? 'Sophomore' : 'Freshman';
}

export function CourseFinder(props: CourseFinderProps) {
  const { catalog } = props;
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [picked, setPicked] = useState<CatalogCourse | null>(null);
  const [manual, setManual] = useState(false);
  const [saving, setSaving] = useState(false);

  const results = useMemo(() => {
    if (!catalog || (!query.trim() && !subject)) return [];
    return searchCatalogCourses(catalog, query, { subject, limit: 60 });
  }, [catalog, query, subject]);

  return (
    <Layer
      title={props.slotLabel ? 'Choose a course' : 'Add a course'}
      sub={
        props.slotLabel
          ? `Filling ${props.slotLabel} on ${props.targetLabel}. Search the ${props.catalogYear} catalog.`
          : `${props.targetLabel}. Search the ${props.catalogYear} catalog by code, title, or subject.`
      }
      size="lg"
      busy={saving}
      onClose={props.onClose}
    >
      {picked || manual ? (
        <AddForm
          {...props}
          picked={picked}
          saving={saving}
          onSavingChange={setSaving}
          onBack={() => {
            if (saving) return;
            setPicked(null);
            setManual(false);
          }}
        />
      ) : (
        <div class="bi-dpb-finder2">
          <div class="bi-dpb-finder2-bar">
            <input
              type="search"
              class="bi-input"
              placeholder="CSCI 3103, algorithms, or ethics"
              aria-label="Search the catalog"
              value={query}
              data-autofocus
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
            />
            <select
              class="bi-input"
              aria-label="Subject"
              value={subject}
              onChange={(e) => setSubject((e.currentTarget as HTMLSelectElement).value)}
            >
              <option value="">All subjects</option>
              {(catalog?.subjects ?? []).map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} {s.name !== s.code ? s.name : ''}
                </option>
              ))}
            </select>
          </div>

          {props.catalogStatus === 'loading' && <p class="bi-dpb-empty">Loading the catalog.</p>}
          {props.catalogStatus === 'error' && (
            <p class="bi-dpb-empty">The catalog didn't load. You can still add a course by hand.</p>
          )}
          {catalog && !query.trim() && !subject && (
            <p class="bi-dpb-empty">{catalog.courses.length} courses in the {catalog.catalogYear} catalog. Start typing to search.</p>
          )}
          {catalog && (query.trim() || subject) && results.length === 0 && <p class="bi-dpb-empty">No catalog courses match.</p>}

          {results.length > 0 && (
            <ul class="bi-dpb-results">
              {results.map((c) => {
                const where = props.onPlan.get(c.code);
                const offered = offeredLabel(c);
                return (
                  <li key={c.code}>
                    <button type="button" class="bi-dpb-result" onClick={() => setPicked(c)}>
                      <span class="bi-dpb-result-top">
                        <span class="bi-strong">{c.code}</span>
                        <span class="bi-dpb-result-title">{c.title}</span>
                        <span class="bi-dpb-muted">{creditText(c)}</span>
                      </span>
                      {c.desc && <span class="bi-dpb-result-desc">{c.desc}</span>}
                      <span class="bi-dpb-result-meta">
                        {c.prereq ? <span>Prereq {formatPrereqExpr(c.prereq)}</span> : c.prereqText ? <span>Prereq {c.prereqText}</span> : null}
                        {offered && <span>{offered}</span>}
                        {where !== undefined && <span class="bi-state plan">On your plan{where ? `, ${where}` : ''}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <p class="bi-dpb-finder2-manual">
            <button type="button" class="bi-btn bi-btn-quiet bi-btn-sm" onClick={() => setManual(true)}>
              Add a course that isn't in the catalog
            </button>
          </p>
        </div>
      )}
    </Layer>
  );
}

function creditText(c: CatalogCourse): string {
  const min = c.min ?? 3;
  const max = c.max ?? min;
  if (max !== min) return `${fmtHrs(min)} to ${fmtHrs(max)} hours`;
  return `${fmtHrs(min)} ${min === 1 ? 'hour' : 'hours'}`;
}

function AddForm(
  props: CourseFinderProps & {
    picked: CatalogCourse | null;
    saving: boolean;
    onSavingChange: (busy: boolean) => void;
    onBack: () => void;
  }
) {
  const { picked } = props;
  const [code, setCode] = useState(picked?.code ?? '');
  const [title, setTitle] = useState(picked?.title ?? '');
  const [hours, setHours] = useState(String(picked?.min ?? 3));
  const [term, setTerm] = useState(props.initialTerm ?? '');
  const sectionChoices = props.sections.includes('ELECTIVES') ? props.sections : [...props.sections, 'ELECTIVES'];
  const defaultSection =
    props.initialSection && sectionChoices.includes(props.initialSection)
      ? props.initialSection
      : sectionChoices.includes('ELECTIVES')
        ? 'ELECTIVES'
        : sectionChoices[0] ?? 'ELECTIVES';
  const [section, setSection] = useState(defaultSection);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);

  const normCode = code.trim().toUpperCase().replace(/\s+/g, ' ');
  const codeMatch = normCode.match(/^([A-Z]{2,5})\s?(\d{3,4}(?:\.5|[A-Z])?)(?:\.0)?$/);
  const valid = Boolean(codeMatch) && Number(hours) > 0;
  const fixed = codeMatch ? `${codeMatch[1]} ${codeMatch[2]}` : normCode;
  const [dept, num] = fixed.split(' ');
  const where = props.onPlan.get(fixed);

  const request = (): FinderAddRequest => ({
    course: {
      code: fixed,
      title: title.trim() || 'Added course',
      hours: Number(hours),
      term,
      section,
      courseLevel: levelFor(num || ''),
      notes: note.trim() || undefined,
    },
    dept: dept || '',
    courseNum: num || '',
    note: note.trim(),
  });

  const addObu = async () => {
    setState('saving');
    props.onSavingChange(true);
    setError('');
    try {
      await props.onAddObu(request());
      setState('idle');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      props.onSavingChange(false);
    }
  };

  return (
    <form
      ref={formRef}
      class="bi-dpb-addform2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !props.saving) props.onAddSandbox(request());
      }}
    >
      <button
        type="button"
        class="bi-btn bi-btn-quiet bi-btn-sm bi-dpb-back"
        disabled={props.saving}
        onClick={props.onBack}
      >
        Back to search
      </button>

      {picked ? (
        <div class="bi-dpb-picked">
          <div class="bi-dpb-result-top">
            <span class="bi-strong">{picked.code}</span>
            <span class="bi-dpb-result-title">{picked.title}</span>
            <span class="bi-dpb-muted">{creditText(picked)}</span>
          </div>
          {picked.desc && <p class="bi-dpb-insp-desc">{picked.desc}</p>}
          <dl class="bi-dpb-insp-facts">
            {(picked.prereq || picked.prereqText) && (
              <div>
                <dt>Prerequisites</dt>
                <dd>{picked.prereq ? formatPrereqExpr(picked.prereq) : picked.prereqText}</dd>
              </div>
            )}
            {(picked.coreq || picked.coreqText) && (
              <div>
                <dt>Corequisites</dt>
                <dd>{picked.coreq ? formatPrereqExpr(picked.coreq) : picked.coreqText}</dd>
              </div>
            )}
            {offeredLabel(picked) && (
              <div>
                <dt>Offered</dt>
                <dd>{offeredLabel(picked)}</dd>
              </div>
            )}
          </dl>
        </div>
      ) : (
        <div class="bi-dpb-fields is-two">
          <label>
            <span>Course code</span>
            <input class="bi-input bi-dpb-in-code" placeholder="CSCI 4013" value={code} data-autofocus onInput={(e) => setCode((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <label>
            <span>Title</span>
            <input class="bi-input" placeholder="Title" value={title} onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)} />
          </label>
        </div>
      )}

      {where !== undefined && <p class="bi-callout" data-tone="warn">{fixed} is already on this plan{where ? ` in ${where}` : ''}.</p>}

      <div class="bi-dpb-fields is-three">
        <label>
          <span>Semester</span>
          <select class="bi-input" value={term} data-autofocus={picked ? true : undefined} onChange={(e) => setTerm((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Unplaced</option>
            {props.termOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Requirement</span>
          <select class="bi-input" value={section} onChange={(e) => setSection((e.currentTarget as HTMLSelectElement).value)}>
            {sectionChoices.map((s) => (
              <option key={s} value={s}>
                {sectionLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Hours</span>
          <input
            class="bi-input"
            type="number"
            min="0.5"
            max="12"
            step="0.5"
            value={hours}
            onInput={(e) => setHours((e.currentTarget as HTMLInputElement).value)}
          />
        </label>
      </div>
      {props.canAddToObu && (
        <label class="bi-dpb-fields">
          <span>Note for INFO, optional</span>
          <input class="bi-input" value={note} maxLength={60} onInput={(e) => setNote((e.currentTarget as HTMLInputElement).value)} />
        </label>
      )}

      {state === 'error' && (
        <p class="bi-callout" data-tone="bad">
          INFO didn't take it. {error}
        </p>
      )}

      <div class="bi-dpb-layer-actions">
        {props.canAddToObu && (
          <button type="button" class="bi-btn bi-btn-primary" disabled={!valid || state === 'saving'} onClick={() => void addObu()}>
            {state === 'saving' ? 'Adding to INFO' : 'Add to INFO plan'}
          </button>
        )}
        <button type="submit" class={`bi-btn${props.canAddToObu ? '' : ' bi-btn-primary'}`} disabled={!valid || state === 'saving'}>
          {props.canAddToObu ? 'Add to sandbox only' : 'Add to sandbox'}
        </button>
      </div>
      <p class="bi-dpb-insp-fine">
        {props.canAddToObu
          ? 'Add to INFO plan writes this course to your draft plan in INFO. The sandbox stays in this browser.'
          : 'Sandbox courses stay in this browser. Your INFO plan does not change.'}
      </p>
    </form>
  );
}
