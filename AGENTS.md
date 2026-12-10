# Better INFO - Agent Safety & Development Guidelines

## Rules for live `info.obu.edu` vs the extension
1. **Agents stay read-only on live `info.obu.edu`.** You may inspect live `info.obu.edu` pages via GET when needed to capture real DOM structure or debug live bugs, as long as you are careful and never click submit/save/delete/register/vote or send mutating POSTs against production.
2. **Better INFO itself may submit user-initiated forms.** When the student explicitly clicks Save/Submit in a Better INFO custom form (such as Work Study hours), the extension may submit that form cleanly. Background/automatic requests in `src/lib/safety.ts` stay strictly GET-only and allowlisted.
3. **Use the local mock server (`npm run mock`) for iterative UI dev and tests.** It serves sanitized fixtures at `http://localhost:4173/info/p3/P4LMENU.php` and logs/blocks POSTs with a dry-run receipt.
4. **Never commit real student PII.** Always scrub name, student ID, DOB, phone numbers, personal emails, addresses, roommate, Wi-Fi passphrase, PO box combo, supervisor/pay details, and financial account details before saving fixtures into `mock-server/fixtures/`.
5. **No external planner APIs.** Course offerings are parsed directly from live `CLASSSCHED.php` on the same origin.

## Commands
- `npm run mock` - Start local sanitized mock server on `http://localhost:4173`
- `npm run test` - Run Vitest suite (parsers against fixtures, safety guardrails, ICS export)
- `npm run typecheck` - TypeScript strict check
- `npm run build` - Build Chrome MV3 (`.output/chrome-mv3`)
- `npm run build:firefox` - Build Firefox MV3 (`.output/firefox-mv3`)
- `npm run build:all` - Build both Chrome and Firefox MV3 bundles
- `npm run zip:all` - Create Chrome & Firefox release zips
