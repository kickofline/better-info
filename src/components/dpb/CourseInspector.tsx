import { useEffect, useState } from 'preact/hooks';
import { formatPrereqExpr, type CatalogIndex, type CourseCheckIssue } from '../../lib/catalog';
import type { ClassSchedOffering, DegreePlanCourse } from '../../lib/parsers/types';
import { Layer } from './Dialog';
import {
  ISSUE_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  fmtHrs,
  hoursLabel,
  leafStatuses,
  meetingLabel,
  offeredLabel,
  offeringId,
  prereqLeaves,
  sectionLabel,
  type LeafStatus,
  type RoadmapCourse,
} from './model';

export interface InspectorObuEdit {
  course: DegreePlanCourse;
  save: (opts: { termLabel: string; note: string }) => Promise<void>;
}

interface CourseInspectorProps {
  course: RoadmapCourse;
  courses: RoadmapCourse[];
  issues: CourseCheckIssue[];
  catalog: CatalogIndex | null;
  catalogYear: string;
  termOptions: string[];
  isCombined: boolean;
  /** Live CLASSSCHED sections for this course, or null if the listing isn't loaded. */
  sections: ClassSchedOffering[] | null;
  sectionsStatus: 'idle' | 'loading' | 'ready' | 'error';
  sectionsTerm: string;
  worksheetIds: Set<string>;
  obuEdit: InspectorObuEdit | null;
  onLoadSections: () => void;
  onToggleSection: (o: ClassSchedOffering) => void;
  onMove: (c: RoadmapCourse, term: string) => void;
  onRemoveCustom: (c: RoadmapCourse) => void;
  onClose: () => void;
}

const LEAF_TEXT: Record<LeafStatus['state'], (l: LeafStatus) => string> = {
  done: () => 'Completed',
  before: (l) => `Planned ${l.term}`,
  same: (l) => `Same term, ${l.term}`,
  late: (l) => (l.term ? `Planned later, ${l.term}` : 'On plan without a semester'),
  missing: () => 'Not on this plan',
};

function leafTone(l: LeafStatus, coreq: boolean): string {
  if (l.state === 'done' || l.state === 'before') return 'ok';
  if (l.state === 'same') return coreq ? 'ok' : 'warn';
  return 'warn';
}

export function CourseInspector(props: CourseInspectorProps) {
  const { course: c, catalog, issues } = props;
  const [saving, setSaving] = useState(false);
  const cat = c.catalog;
  const subject = cat?.subjName ? `${cat.subjName}` : '';
  const credits =
    cat && cat.max && cat.min !== undefined && cat.max !== cat.min ? `${fmtHrs(cat.min)} to ${fmtHrs(cat.max)} hours` : hoursLabel(c.hours);
  const options = c.term && !props.termOptions.includes(c.term) ? [c.term, ...props.termOptions] : props.termOptions;

  const prereqs = leafStatuses(catalog, prereqLeaves(cat?.prereq), props.courses, c.term);
  const coreqs = leafStatuses(catalog, prereqLeaves(cat?.coreq), props.courses, c.term);
  const offered = offeredLabel(cat);
  const earned = c.status === 'completed' || c.status === 'transfer';

  return (
    <Layer
      variant="drawer"
      title={c.title}
      busy={saving}
      onClose={props.onClose}
      head={
        <div class="bi-dpb-insp-code">
          <span class="bi-strong">{c.code}</span>
          <span>{credits}</span>
          {subject && <span>{subject}</span>}
        </div>
      }
      sub={
        <span class="bi-dpb-insp-status">
          <span class={`bi-state ${STATUS_TONE[c.status]}`}>
            {STATUS_LABEL[c.status]}
            {c.grade && earned ? `, ${c.grade}` : ''}
          </span>
          {c.term && <span>{c.term}</span>}
          {c.sections.map((s) => (
            <span key={s}>{sectionLabel(s)}</span>
          ))}
          {props.isCombined && <span>{c.planLabels.join(' and ')} plan</span>}
        </span>
      }
    >
      {c.isEditable && (
        <section class="bi-dpb-insp-sec">
          <h3 class="bi-dpb-insp-h">Semester</h3>
          <div class="bi-dpb-insp-move">
            <label class="bi-sr" for={`insp-term-${c.key}`}>
              Semester for {c.code}
            </label>
            <select
              id={`insp-term-${c.key}`}
              class="bi-input"
              value={c.term}
              data-autofocus
              onChange={(e) => props.onMove(c, (e.currentTarget as HTMLSelectElement).value)}
            >
              <option value="">Unplaced</option>
              {options.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {c.isMoved && (
              <button type="button" class="bi-btn bi-btn-sm" onClick={() => props.onMove(c, c.stockTerm)}>
                Undo move
              </button>
            )}
            {c.isCustom && (
              <button
                type="button"
                class="bi-btn bi-btn-sm"
                onClick={() => {
                  props.onRemoveCustom(c);
                  props.onClose();
                }}
              >
                Remove
              </button>
            )}
          </div>
          {c.isMoved && <p class="bi-dpb-insp-fine">INFO has it in {c.stockTerm || 'no semester'}.</p>}
        </section>
      )}

      {!earned && (
        <section class="bi-dpb-insp-sec">
          <h3 class="bi-dpb-insp-h">Checks</h3>
          {!cat ? (
            <p class="bi-dpb-insp-fine">
              {props.catalog ? `Not in the ${props.catalogYear} catalog, so there is nothing to check.` : 'The catalog is not loaded.'}
            </p>
          ) : (
            <>
              {issues.length > 0 ? (
                <ul class="bi-dpb-issue-list">
                  {issues.map((i) => (
                    <li key={i.kind + i.message}>
                      <span class={`bi-state ${i.severity === 'warn' ? 'warn' : ''}`}>{ISSUE_LABEL[i.kind]}</span>
                      <span>{i.message}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p class="bi-state ok">No problems with this placement.</p>
              )}
              <dl class="bi-dpb-insp-facts">
                {cat.prereq ? (
                  <RequirementRow label="Prerequisites" text={formatPrereqExpr(cat.prereq)} leaves={prereqs} coreq={false} />
                ) : cat.prereqText ? (
                  <div>
                    <dt>Prerequisites</dt>
                    <dd>{cat.prereqText}</dd>
                  </div>
                ) : null}
                {cat.coreq ? (
                  <RequirementRow label="Corequisites" text={formatPrereqExpr(cat.coreq)} leaves={coreqs} coreq />
                ) : cat.coreqText ? (
                  <div>
                    <dt>Corequisites</dt>
                    <dd>{cat.coreqText}</dd>
                  </div>
                ) : null}
                {cat.standing && (
                  <div>
                    <dt>Standing</dt>
                    <dd>{cat.standing.charAt(0).toUpperCase() + cat.standing.slice(1)} standing</dd>
                  </div>
                )}
                {offered && (
                  <div>
                    <dt>Offered</dt>
                    <dd>{offered}</dd>
                  </div>
                )}
                {cat.xlist && cat.xlist.length > 0 && (
                  <div>
                    <dt>Cross-listed</dt>
                    <dd>{cat.xlist.join(', ')}</dd>
                  </div>
                )}
              </dl>
            </>
          )}
        </section>
      )}

      {cat?.desc && (
        <section class="bi-dpb-insp-sec">
          <h3 class="bi-dpb-insp-h">Description</h3>
          <p class="bi-dpb-insp-desc">{cat.desc}</p>
          {c.obuTitle && c.obuTitle !== c.title && <p class="bi-dpb-insp-fine">INFO lists it as {c.obuTitle}.</p>}
        </section>
      )}

      {(c.transferSource || c.substitution || c.notes.length > 0) && (
        <section class="bi-dpb-insp-sec">
          <h3 class="bi-dpb-insp-h">From INFO</h3>
          <dl class="bi-dpb-insp-facts">
            {c.transferSource && (
              <div>
                <dt>Transfer</dt>
                <dd>{c.transferSource}</dd>
              </div>
            )}
            {c.substitution && (
              <div>
                <dt>Substitution</dt>
                <dd>{c.substitution}</dd>
              </div>
            )}
            {c.notes.length > 0 && (
              <div>
                <dt>Notes</dt>
                <dd>
                  {c.notes.map((n) => (
                    <span key={n} class="bi-dpb-insp-note">
                      {n}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {!earned && c.status !== 'not_required' && (
        <SectionsBlock {...props} />
      )}

      {props.obuEdit && <ObuEditForm key={c.key} course={c} edit={props.obuEdit} options={options} onSavingChange={setSaving} />}
    </Layer>
  );
}

function RequirementRow({ label, text, leaves, coreq }: { label: string; text: string; leaves: LeafStatus[]; coreq: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {(leaves.length !== 1 || leaves[0].code !== text) && <span>{text}</span>}
        {leaves.length > 0 && (
          <ul class="bi-dpb-leaf-list">
            {leaves.map((l) => (
              <li key={l.code}>
                <span class="bi-strong">{l.code}</span>
                <span class={`bi-state ${leafTone(l, coreq)}`}>{LEAF_TEXT[l.state](l)}</span>
              </li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}

function SectionsBlock(props: CourseInspectorProps) {
  const { sections, sectionsStatus } = props;
  return (
    <section class="bi-dpb-insp-sec">
      <h3 class="bi-dpb-insp-h">Sections{props.sectionsTerm ? ` in ${props.sectionsTerm}` : ''}</h3>
      {sectionsStatus === 'idle' && (
        <button type="button" class="bi-btn bi-btn-sm" onClick={props.onLoadSections}>
          Look up sections
        </button>
      )}
      {sectionsStatus === 'loading' && <p class="bi-dpb-insp-fine">Loading the course listing.</p>}
      {sectionsStatus === 'error' && <p class="bi-state bad">Couldn't load the course listing.</p>}
      {sectionsStatus === 'ready' && sections && sections.length === 0 && (
        <p class="bi-dpb-insp-fine">No sections on the loaded listing pages.</p>
      )}
      {sections && sections.length > 0 && (
        <ul class="bi-dpb-insp-sections">
          {sections.map((o) => {
            const added = props.worksheetIds.has(offeringId(o));
            return (
              <li key={offeringId(o)}>
                <div>
                  <div>{meetingLabel(o)}</div>
                  <div class="bi-dpb-muted">
                    Seq {o.seq}, {o.instructor || 'Staff'}, {o.isFull ? 'full' : `${o.openSeats} open`}
                  </div>
                </div>
                <button
                  type="button"
                  class={`bi-btn bi-btn-sm${added ? ' bi-btn-primary' : ''}`}
                  aria-pressed={added}
                  onClick={() => props.onToggleSection(o)}
                >
                  {added ? 'On worksheet' : 'Add to worksheet'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ObuEditForm({
  course,
  edit,
  options,
  onSavingChange,
}: {
  course: RoadmapCourse;
  edit: InspectorObuEdit;
  options: string[];
  onSavingChange: (busy: boolean) => void;
}) {
  const [term, setTerm] = useState(course.term);
  const [note, setNote] = useState(course.notes[0] ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');

  useEffect(() => setTerm(course.term), [course.term]);

  const submit = async (e: Event) => {
    e.preventDefault();
    setState('saving');
    onSavingChange(true);
    setError('');
    try {
      await edit.save({ termLabel: term, note });
      setState('saved');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      onSavingChange(false);
    }
  };

  return (
    <section class="bi-dpb-insp-sec">
      <h3 class="bi-dpb-insp-h">Update in INFO</h3>
      <p class="bi-dpb-insp-fine">This is a draft plan, so you can change this course in INFO directly.</p>
      <form class="bi-dpb-insp-form" onSubmit={(e) => void submit(e)}>
        <label>
          <span>Semester</span>
          <select class="bi-input" value={term} onChange={(e) => setTerm((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Unplanned</option>
            {options.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Note</span>
          <input class="bi-input" value={note} maxLength={60} onInput={(e) => setNote((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <div class="bi-actions-row">
          <button type="submit" class="bi-btn bi-btn-sm bi-btn-primary" disabled={state === 'saving'}>
            {state === 'saving' ? 'Saving' : 'Save to INFO'}
          </button>
          {state === 'saved' && <span class="bi-state ok">Saved to INFO</span>}
          {state === 'error' && <span class="bi-state bad">{error}</span>}
        </div>
      </form>
    </section>
  );
}
