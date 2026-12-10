# AI Workflow

> Draft prepared with the AI assistant. Sections marked **[TO COMPLETE]** need the author's own account. They are left blank on purpose rather than invented.

## Tools used

- **Claude (chat)** — initial analysis of the assignment, stack choice, early scaffolding code (Phase A/B: schema, seed, mock login, access gate, dashboard).
- **Claude Code (Opus, in the Claude desktop app)** — codebase analysis, implementation of the editor, autosave, sharing, import, tests and docs, plus browser checks in the app's built-in browser.
- [TO COMPLETE: any other tools, e.g. editor autocomplete]

## Where AI sped things up

- Scaffolding repetitive pieces: route handlers with consistent validation and error shape, Tailwind UI for the dashboard, editor toolbar and share dialog.
- Reading the installed Next.js 16 docs (`node_modules/next/dist/docs`) to catch version differences before writing code:
  - `next lint` no longer exists, so lint now runs `eslint .`.
  - With Cache Components enabled, `export const dynamic` isn't supported.
  - `error.tsx` receives `retry`.
- Writing the test suites: unit tests for rules and converters, plus an integration suite that calls the real route handlers against Postgres.
- Drafting README / ARCHITECTURE.

## Technical decisions suggested by AI

- Store content as HTML and render it only through TipTap's schema, never `dangerouslySetInnerHTML`. Escape raw HTML in imported Markdown.
- One authorization gate (`loadDocWithAccess`) used by every handler, plus a DB unique constraint as the final duplicate-share guard.
- Pull the autosave logic into a framework-free module (`lib/autosave.ts`) so the debounce, one-save-at-a-time and retry behaviour can be unit-tested.
- Share dialog uses a user dropdown instead of email entry, to match the brief's wording.
- Pin Prisma 6 to avoid the Prisma 7 configuration changes under time pressure.

## AI output that was corrected during implementation

Found and fixed during the session, each verified afterwards:

- **Dev-only bug in the share dialog.** It opened and closed immediately because the effect cleanup called `dialog.close()`. Under React StrictMode the effect runs twice, so the close event unmounted the dialog. Found in the browser check; fixed by not closing in the cleanup.
- **Lint violations.** The original placeholder document page built JSX inside `try/catch` (22 lint errors). It was rewritten to turn errors into a result value first.
- **Seed command location.** It was moved from `package.json#prisma.seed` to `prisma.config.ts` (`migrations.seed`), because a Prisma config file is present.
- **Environment variable names.** Earlier (Phase A), the AI assumed env var names from Vercel's Neon integration that did not match. The project switched to local Postgres with an explicit `DATABASE_URL`.
- [TO COMPLETE: suggestions you rejected or rewrote yourself, and why]

## Verification performed

Automated, run during implementation:

- `npm test`: 28 tests across 4 files, all passing.
  - Access rules.
  - Share rules: self-share, duplicate, non-owner.
  - Import validation and conversion, including script escaping and invalid UTF-8.
  - Autosave debounce, retry and one-save-at-a-time behaviour.
  - API integration: 401 when signed out; 403 for strangers on GET/PATCH/DELETE; editor vs viewer permissions; duplicate shares return 409 and self-shares 400; Markdown import keeps formatting; bad file types and empty files are rejected.
- `npm run lint`, `npm run typecheck`, `npm run build`: all clean.

Browser checks by the AI assistant (in-app browser, local dev server):

- Signed in as Alice, created a document, applied H1, bold, italic, underline and both list types from the toolbar and shortcuts. The toolbar showed active states.
- Renamed the document, reloaded, and confirmed the title and formatting persisted.
- Shared with Bob as viewer. The empty-selection error appeared. A direct duplicate POST returned 409.
- Switched to Bob: the document showed under "Shared with me" as *View only*, opened read-only with no toolbar, and a direct PATCH returned 403.
- An unshared document showed the "No access" page.
- Imported a Markdown file through the API: headings, lists and bold/italic rendered, and an embedded `<script>` showed as plain text. A `.png` returned 415 and an empty `.txt` returned 400.
- Checked dashboard and editor at phone width.

Not verified by the AI:

- The file picker in the dashboard's Import button. The built-in browser cannot drive OS file dialogs, so the endpoint was exercised directly.
- Typing Markdown shortcuts (e.g. `# `). The automation tool's synthetic typing did not trigger TipTap's input rules, so this is untested.
- A `.docx` import with a real Word file.

Editor toolbar and menu bar (second iteration), checked by the AI assistant:

- `npm run lint`, `npm run typecheck`, `npm run build`: clean. `npm test`: 39 tests across 5 files passing, including `tests/editor-formatting.test.ts` (round-trip of styles, colors, alignment, line height, indent, tables, images, checklists, links, page breaks; `javascript:` links dropped; find/replace) and an API test for "Make a copy" (reader gets an owned copy, stranger gets 403).
- In the browser (desktop width): opened Format → Text submenu; applied a text color from the palette with the selection kept; inserted a 3×3 table from the grid; reloaded and confirmed both persisted; Ctrl/⌘+K inserted a link with `https://` added; Ctrl/⌘+Z removed it; Ctrl/⌘+H find highlighted matches.
- At phone width the page and toolbar first overflowed the screen; fixed (page shrinks to fit with compact padding, toolbar scrolls) and rechecked on a production build.

- `.docx` colour import: mammoth drops run colours, so `src/lib/docx-colors.ts` reads them from the Word XML first. Covered by `tests/docx-import.test.ts` (generated .docx files) and checked in the browser by importing a generated coloured .docx through `/api/import`.

Not verified by the AI: printing to paper, image upload through the OS file picker, full screen, clipboard paste permission prompts, every individual menu item.

Pages, headers/footers, page numbers and export (third iteration), checked by the AI assistant:

- `npm run lint`, `npm run typecheck`, `npm run build`: clean. `npm test`: 66 tests across 8 files passing, including `tests/pagination-layout.test.ts` (page-break and overflow placement, page-number rules, first-page header), `tests/export.test.ts` (every format generated from one rich document; DOCX/ODT/EPUB unzipped and XML parsed; DOCX header/first-page header/footer, PAGE field, page break, table, image; ODT page layout and page-number field; PDF multi-page with per-page header/footer and computed numbers; RTF fields, colours, escaping) and an API test that `pageSettings` persists and invalid values are rejected.
- In the browser on a production build (`next start`): a 40-paragraph document laid out on 3 sheets; Insert → Break → Page break moved the following text to page 2 (4 sheets); Insert → Page numbers with bottom-center, start 5, hidden on page 1 showed 6, 7, 8; Insert → Headers & footers → Header, typed text, made it bold from the toolbar (body unchanged), Escape; reloaded and all of it persisted.
- Found and fixed during that check: the autosaver ignored patches that only changed page settings, so they never saved. A regression test was added.
- Clicked every File → Download format in the browser and confirmed each produced a non-empty file with the right type and signature; the browser-generated PDF had 4 pages, matching the editor.

Not verified by the AI: opening the exported files in Word, LibreOffice, Pages or an e-reader; the Print (Ctrl/⌘+P) PDF window (popup handling); the "Different first page" toggle and footer editing through the UI (covered by unit tests only); phone-width layout of the page sheets.

Authentication (fourth iteration), checked by the AI assistant:

- `npm run lint`, `npm run typecheck`, `npm run build`: clean. `npm test`: 112 tests across 10 files passing, including `tests/auth-validation.test.ts` (username/email/password examples from the spec, strength levels, redirect safety, scrypt hashing, rate limiter) and `tests/auth-api.test.ts` (real route handlers and database: field errors, hashed storage, HttpOnly cookie, duplicate username/email case-insensitively, availability, login by username and by email, identical error for wrong password vs unknown account, remember-me cookie lifetime, 401 without session, logout invalidates a copied token, expired sessions, per-account login rate limit, forgot-password gives the same answer for unknown emails, reset token works once, ends old sessions, expired/fake tokens rejected). The existing API authorization tests now authenticate with real session tokens.
- In the browser on a production build: protected document URL redirected to `/login?next=…`; on sign-up, invalid username/email/weak password/mismatch each showed the right message under the field and the button stayed disabled; a taken username was reported by the availability check; the show/hide toggle switched the input type; a valid sign-up landed on the dashboard with the session cookie not readable from JavaScript; `/login` redirected back to the dashboard while signed in; Log out returned to sign-in and the dashboard was protected again; a wrong password showed the generic message; signing in with a mixed-case email worked and survived a reload; forgot-password showed the generic confirmation and stored a 1-hour token; an invalid reset link showed the error page; sign-up fits a 375 px screen in light mode. The test account was deleted afterwards.

Not verified by the AI: completing a reset through the browser (production mode doesn't log the link; the full flow is covered by the API test), the 30-day cookie across a real browser restart, screen-reader output.

[TO COMPLETE: your own manual testing results]

## Known limitations / areas for human review

- Password reset emails are not sent by a real provider yet (logged in development only).
- In-memory rate limiting (per instance).
- Last-write-wins saves with no conflict detection.
- [TO COMPLETE: anything you reviewed line by line, and anything you'd flag]
