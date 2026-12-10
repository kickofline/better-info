import type { JobPosting } from './types';

function clean(s: string | null | undefined): string {
  return (s || '').replace(/\u00a0/g, ' ').trim().replace(/\s+/g, ' ');
}

export function parseJobBoard(doc: Document): JobPosting[] {
  const table = doc.querySelector<HTMLTableElement>('table#listtable, table.mainlist');
  if (!table) return [];

  const jobs: JobPosting[] = [];
  for (let i = 1; i < table.rows.length; i++) {
    const cells = Array.from(table.rows[i].cells);
    if (cells.length < 10) continue;
    const endDate = clean(cells[1]?.textContent);
    const title = clean(cells[2]?.textContent);
    const employer = clean(cells[3]?.textContent);
    const jobType = clean(cells[4]?.textContent);
    const prefClass = clean(cells[5]?.textContent);
    const alumConn = /^yes$/i.test(clean(cells[6]?.textContent));
    const webLink = cells[7]?.querySelector('a')?.getAttribute('href') || clean(cells[7]?.textContent);
    const contactName = clean(cells[8]?.textContent);
    const contactEmail = clean(cells[9]?.textContent);

    if (!title && !employer) continue;
    jobs.push({
      id: `${employer}::${title}::${endDate}`.toLowerCase(),
      endDate,
      title,
      employer,
      jobType,
      prefClass,
      alumConn,
      website: webLink,
      contactName,
      contactEmail,
    });
  }
  return jobs;
}
