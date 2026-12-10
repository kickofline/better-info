# Better INFO

Better INFO is an unofficial Chrome and Firefox (Manifest V3) extension that rebuilds Ouachita Baptist University's student portal (`info.obu.edu`).

OBU INFO runs on an older IBM i WebSmart frame layout that makes everyday tasks like checking your schedule, browsing open sections, or planning four years of classes slower than they need to be. Better INFO keeps the real backend underneath, wraps the portal in a cleaner layout, and replaces the pages you use most with faster views. You can switch back to the original OBU page at any time with one click.

## What it adds

- **Portal shell.** Collapsible sidebar with pinned pages, light and dark themes, a `Ctrl+K` (`Cmd+K` on macOS) jump menu covering all 55+ INFO routes, URL hash deep linking, and an **Original INFO** button that restores the stock page without losing form input.
- **Degree plan builder.** Replaces OBU's static degree check table with a horizontally scrolling semester board, a single collapsed **Transfer** column, department color markers, and clickable **Choose a course** slots. Bundles OBU's 2025-26 and 2026-27 course catalogs locally for full course titles, descriptions, prerequisite and corequisite checks, class standing checks, and Fall/Spring odd/even-year offering checks. Includes catalog-aware **Auto-populate** with 1-click undo, drag-and-drop course moves and semester swaps, a course inspector drawer with live `CLASSSCHED.php` sections, a next-term timetable builder, and explicit user-triggered saving to INFO (creating undeclared drafts, saving planned semesters, and editing or deleting drafts).
- **Dashboard.** Aggregates your next class, chapel credits and absences, Arts Series and Honors progress, account balance, and PO box into one landing view, with a global privacy blur toggle for balances and personal details.
- **Weekly schedule and `.ics` export.** Visual weekly grid for `STUSCHED.php` and `P3Calendar.php`, one-click `.ics` calendar export for Google Calendar, Apple Calendar, or Outlook, and OBU time-slot final exam lookup.
- **Grades and unofficial transcript.** Term-by-term GPA breakdown, transfer vs. OBU credit totals, and a live what-if GPA calculator on `GRADES.php`.
- **Course listing enhancer (`CLASSSCHED.php`).** Instant client-side filtering (open seats only, fits your current schedule, needed for your degree plan) and multi-page loading.
- **Work study, finance, campus info, and job board.** Custom views for `WS_STUHOURS.php` (with an inline hours logger and pay summary), `FININFO.php`, `REGBILL.php`, `USPSBOX.php`, `STUSERVINFO.php`, `STUPROFILE.php`, `SUBSHEET.php`, `GENACADEMIC.php`, and `JOBBOARD.php`. Every remaining INFO page gets a clean base stylesheet without changing its native forms.

## Privacy and safety

- **Local only.** Better INFO runs entirely in your browser and only talks to `info.obu.edu`. There is no analytics script, no external backend, and no telemetry.
- **Explicit writes only.** Background page loads go through a GET-only allowlist (`src/lib/safety.ts`) cached in memory only, so student records are cleared on logout or reload. Form submissions (logging work-study hours, creating an undeclared draft plan, or saving planned semesters) only happen when you click save or submit.
- **No advisor submission.** Better INFO never renders or triggers OBU's "Submit to Advisor" action and blocks deleting declared plans. Use the **Original INFO** toggle whenever you want to officially submit or declare a plan.

## Installing from source

Requirements: Node.js 20+ and npm.

```bash
git clone https://github.com/kickofline/better-info.git
cd better-info
npm install
npm run build:all
```

- **Chrome / Chromium / Edge:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select `.output/chrome-mv3`.
- **Firefox (127+):** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `.output/firefox-mv3/manifest.json`. (Firefox release builds require Mozilla signing for permanent installation; temporary add-ons stay loaded until Firefox restarts.)

To package release zips for both browsers:

```bash
npm run zip:all
```

## Local development

Never test unfinished changes directly against live `info.obu.edu`. The repo includes a local mock server (`mock-server/server.mjs`) backed by sanitized HTML fixtures so you can develop and test offline:

```bash
npm run mock
```

Then in a second terminal:

```bash
npm run dev          # Chrome MV3 dev build (watches files)
npm run dev:firefox  # Firefox MV3 dev build
```

Open `http://localhost:4173/info/p3/P4LMENU.php` to test against the mock portal.

### Checks and tests

```bash
npm run typecheck
npm test
npm run build:all
```

### Updating catalog data

The compacted catalog bundles in `src/public/data/catalog-2025-26.json` and `src/public/data/catalog-2026-27.json` are generated from [obu-course-planner](https://github.com/kickofline/obu-course-planner) using `scripts/sync-catalog.cjs`:

```bash
OBU_PLANNER_DATA_DIR=/path/to/obu-course-planner/src/obu_course_planner/data/planner node scripts/sync-catalog.cjs
```

## Disclaimer

Better INFO is an independent, unofficial student project and is not affiliated with, endorsed by, or maintained by Ouachita Baptist University. Always double-check graduation requirements and registration details against official OBU records and your academic advisor.

## License

[MIT](LICENSE)
