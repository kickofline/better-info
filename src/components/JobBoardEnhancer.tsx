import { useMemo, useState } from 'preact/hooks';
import type { JobPosting } from '../lib/parsers/types';
import { saveSettings } from '../lib/storage';

interface JobBoardEnhancerProps {
  jobs: JobPosting[];
  initialBookmarks: string[];
}

export function JobBoardEnhancer({ jobs, initialBookmarks }: JobBoardEnhancerProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [alumOnly, setAlumOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [bookmarks, setBookmarks] = useState<string[]>(initialBookmarks);
  const [showRaw, setShowRaw] = useState(false);

  const jobTypes = useMemo(() => {
    return ['ALL', ...new Set(jobs.map((j) => j.jobType).filter(Boolean))];
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((j) => {
      if (typeFilter !== 'ALL' && j.jobType !== typeFilter) return false;
      if (alumOnly && !j.alumConn) return false;
      if (savedOnly && !bookmarks.includes(j.id)) return false;
      if (q && !`${j.title} ${j.employer} ${j.jobType} ${j.contactName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [jobs, query, typeFilter, alumOnly, savedOnly, bookmarks]);

  const toggleBookmark = async (id: string) => {
    const next = bookmarks.includes(id) ? bookmarks.filter((b) => b !== id) : [...bookmarks, id];
    setBookmarks(next);
    await saveSettings({ bookmarkedJobs: next });
  };

  const toggleRaw = () => {
    const next = !showRaw;
    setShowRaw(next);
    document.documentElement.classList.toggle('bi-replaced-view', !next);
  };

  return (
    <div class="bi-root">
      <div class="bi-page-head">
        <div>
          <h1 class="bi-page-title">Job board</h1>
          <p class="bi-page-sub">
            {filtered.length === jobs.length ? `${jobs.length} postings` : `${filtered.length} of ${jobs.length} postings`}
          </p>
        </div>
        <button type="button" class="bi-btn bi-btn-quiet" onClick={toggleRaw}>
          {showRaw ? 'Hide OBU page' : 'Show OBU page'}
        </button>
      </div>

      <div class="bi-cs-toolbar">
        <input
          class="bi-input bi-grow"
          type="search"
          aria-label="Search postings"
          placeholder="Search title, employer, or contact"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
        <select
          class="bi-input"
          aria-label="Job type"
          value={typeFilter}
          onChange={(e) => setTypeFilter((e.target as HTMLSelectElement).value)}
        >
          {jobTypes.map((t) => (
            <option key={t} value={t}>
              {t === 'ALL' ? 'All job types' : t}
            </option>
          ))}
        </select>
        <button
          type="button"
          class={`bi-chip${alumOnly ? ' is-active' : ''}`}
          aria-pressed={alumOnly}
          onClick={() => setAlumOnly((v) => !v)}
        >
          OBU alumni contact
        </button>
        <button
          type="button"
          class={`bi-chip${savedOnly ? ' is-active' : ''}`}
          aria-pressed={savedOnly}
          onClick={() => setSavedOnly((v) => !v)}
        >
          Saved, {bookmarks.length}
        </button>
      </div>

      <section class="bi-card">
        {filtered.length === 0 ? (
          <p class="bi-muted">No postings match these filters.</p>
        ) : (
          <div class="bi-table-wrap">
            <table class="bi-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Type</th>
                  <th>Closes</th>
                  <th>Contact</th>
                  <th>
                    <span class="bi-sr">Save</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((j) => {
                  const saved = bookmarks.includes(j.id);
                  return (
                    <tr key={j.id}>
                      <td>
                        <div class="bi-strong">
                          {j.website && /^https?:\/\//i.test(j.website) ? (
                            <a href={j.website} target="_blank" rel="noopener noreferrer">
                              {j.title}
                            </a>
                          ) : (
                            j.title
                          )}
                        </div>
                        <div class="bi-cell-sub">
                          {j.employer}
                          {j.alumConn && <span class="bi-state plan">, alumni contact</span>}
                        </div>
                      </td>
                      <td>{j.jobType || 'Listing'}</td>
                      <td class="bi-nowrap">{j.endDate}</td>
                      <td>
                        <div>{j.contactName}</div>
                        {j.contactEmail && (
                          <a class="bi-small" href={`mailto:${j.contactEmail}`}>
                            {j.contactEmail}
                          </a>
                        )}
                      </td>
                      <td class="num">
                        <button
                          type="button"
                          class={`bi-btn bi-btn-sm${saved ? '' : ' bi-btn-quiet'}`}
                          aria-pressed={saved}
                          onClick={() => toggleBookmark(j.id)}
                        >
                          {saved ? 'Saved' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
