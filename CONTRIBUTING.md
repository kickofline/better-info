# Contributing to Better INFO

Pull requests and bug reports are welcome. Because this extension interacts with a live university portal (`info.obu.edu`), please follow a few rules when contributing.

## Development setup

1. Install dependencies: `npm install`
2. Start the local sanitized mock server: `npm run mock` (serves `http://localhost:4173/info/p3/P4LMENU.php`)
3. Run tests and typechecking before opening a PR:

```bash
npm run typecheck
npm test
npm run build:all
```

## Safety and privacy rules

- **Never commit real student data.** Any fixture added to `mock-server/fixtures/` must have names, student IDs, dates of birth, phone numbers, email addresses, room numbers, PO box combinations, Wi-Fi passphrases, financial account details, and third-party contact info replaced with fake values.
- **Keep background fetches read-only.** Automatic requests in `src/lib/safety.ts` must stay GET-only and allowlisted. Never strip or bypass `assertReadOnlyUrl` or `sanitizeReadOnlyRoute`.
- **Keep writes explicit and reversible.** Only send POST requests in direct response to a user clicking a clear save or submit button, verify the response is not an expired login screen, and never add automated advisor-submission or degree-declaration actions.
- **No external network calls.** Better INFO talks only to `info.obu.edu` (and `localhost:4173` in dev mode). Do not add analytics, telemetry, or external API dependencies.

## Project layout

- `src/entrypoints/` - Extension shell (`shell.content.tsx`), frame router (`frame.content.tsx`), background catalog loader (`background.ts`), and popup (`popup/`).
- `src/components/` - Preact views for each INFO page and `dpb/` subcomponents for the Degree Plan Builder.
- `src/lib/parsers/` - DOM parsers for OBU WebSmart HTML pages.
- `src/lib/catalog.ts` - Catalog loader, prerequisite/offering checker, and auto-populate solver.
- `src/lib/degreePlanApi.ts` - Explicit OBU degree plan write helpers (`dpWizard.php`, `PostPlannedSemesters`, draft edits/deletion).
- `mock-server/` - Offline fixture server for development and browser verification.
- `tests/` - Vitest unit tests (`happy-dom`).
