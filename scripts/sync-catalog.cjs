#!/usr/bin/env node
/**
 * Compacts OBU catalog planner JSON bundles from obu-course-planner into
 * src/public/data/catalog-<year>.json so Better INFO can load full course
 * titles, descriptions, prerequisites, corequisites, standing, offering
 * patterns, cross-listed equivalents, and program requirement trees lazily
 * via chrome.runtime.getURL() with zero impact on content-script bundle size.
 */

const fs = require('node:fs');
const path = require('node:path');

const SOURCE_DIR =
  process.env.OBU_PLANNER_DATA_DIR ||
  path.resolve(__dirname, '../../obu-course-planner/src/obu_course_planner/data/planner');
const OUT_DIR = path.resolve(__dirname, '../src/public/data');
const YEARS = ['2025-26', '2026-27'];

function omitEmpty(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '' || v === false) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const year of YEARS) {
  const srcPath = path.join(SOURCE_DIR, `${year}.json`);
  if (!fs.existsSync(srcPath)) {
    console.error(`Missing catalog bundle: ${srcPath}`);
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(srcPath, 'utf8'));

  const courses = (raw.courses || []).map((c) => {
    const offered = c.offered
      ? omitEmpty({
          terms: c.offered.terms,
          years: c.offered.years,
          on_demand: c.offered.on_demand,
        })
      : undefined;
    return omitEmpty({
      code: c.code,
      title: c.title,
      min: c.hours_min,
      max: c.hours_max,
      subj: c.subject,
      subjName: c.subject_name,
      level: c.level,
      desc: c.description,
      prereqText: c.prereq_text,
      prereq: c.prereq,
      standing: c.standing,
      prereqOther: c.prereq_other,
      coreqText: c.coreq_text,
      coreq: c.coreq,
      offeredText: c.offered_text,
      offered: offered && Object.keys(offered).length > 0 ? offered : undefined,
      rep: c.repeatable ? true : undefined,
      xlist: c.cross_listed,
    });
  });

  const programs = (raw.programs || []).map((p) =>
    omitEmpty({
      id: p.id,
      kind: p.kind,
      name: p.name,
      degree: p.degree,
      emphasis: p.emphasis,
      dept: p.department,
      hours: p.stated_hours,
      reqMinor: p.requires_minor === false ? false : undefined,
      notes: p.notes,
      requirements: p.requirements,
    })
  );

  const bundle = {
    catalogYear: raw.catalog_year || year,
    rules: raw.rules || {},
    courses,
    programs,
  };

  const outPath = path.join(OUT_DIR, `catalog-${year}.json`);
  const json = JSON.stringify(bundle);
  fs.writeFileSync(outPath, json, 'utf8');
  console.log(
    `Wrote ${path.relative(process.cwd(), outPath)}: ${courses.length} courses, ${programs.length} programs (${(json.length / 1024).toFixed(1)} KB)`
  );
}
