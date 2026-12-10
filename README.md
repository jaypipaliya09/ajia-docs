# Ajaia Docs

A lightweight collaborative document editor inspired by Google Docs. Users can create, edit, import and share rich-text documents. Built as a time-boxed take-home (4–6 h).

**Live demo:** _TBD — add URL after deployment_

## Features

- **Accounts** — sign up with username, email and password; sign in with username *or* email; "Keep me signed in" (30 days); log out; forgot/reset password with a one-time link.
  - Live validation under each field (on blur, then as you type), username/email availability checks, password rules checklist and Weak/Medium/Strong meter, show/hide password, submit disabled until valid, loading states, no double submits.
  - Passwords hashed with scrypt; server-side sessions in HTTP-only SameSite cookies; rate limiting on every auth endpoint; login errors don't reveal whether an account exists.
  - Signed-out visitors are sent to sign-in (and back to the page they wanted afterwards); signed-in users are sent away from sign-in/sign-up.
- **Dashboard** — "My documents" and "Shared with me", with owner, permission badge, last-modified time, empty and loading states.
- **Google Docs-style editor** (TipTap) with a menu bar (File, Edit, View, Insert, Format, Tools, Help) and a formatting toolbar:
  - Paragraph styles (Normal, Title, Subtitle, Heading 1–6), font family, font size (presets, +/−, custom).
  - Bold, italic, underline, strikethrough, superscript, subscript, text color and highlight (palette + custom), clear formatting.
  - Links (Ctrl/⌘+K popover), images (upload ≤ 500 KB or URL, resizable), tables (grid picker; add/delete rows and columns from Format → Table), horizontal line, page break, special characters, date/time.
  - Alignment, line spacing, indent/outdent, bulleted, numbered and checklist lists.
  - Find and replace, word count, document outline, ruler, zoom 50–200 %, make a copy.
  - **Pages**: print layout shows real US Letter pages with the document's margins and gaps between sheets. Content is measured and flows onto the next page; Insert → Break → Page break moves what follows to a new page.
  - **Headers & footers** (Insert → Headers & footers, or double-click the top/bottom margin): rich text with the normal toolbar, "Different first page", distance from the edge, remove.
  - **Page numbers** (Insert → Page numbers…): top/bottom × left/center/right, start number, hide on first page. Numbers are computed from the laid-out pages, never stored as text.
  - Page setup (orientation, margins, page color, header/footer distance), headers/footers and page numbers are **saved with the document** (`Document.pageSettings`).
  - **File → Download**: Word (.docx), OpenDocument (.odt), PDF, RTF, plain text, web page (.html), Markdown, EPUB. Print (Ctrl/⌘+P) opens the same paginated PDF.
  - Active states follow the cursor. On narrow screens less-used buttons move into a ⋮ overflow menu and the toolbar scrolls.
  - Features that aren't supported (columns, comments) are shown disabled and labelled, not faked.
- **Autosave** — debounced (~800 ms) with a visible *Unsaved changes / Saving… / All changes saved / Save failed* status, retry on failure, and a warning before closing the tab with unsaved edits.
- **Rename** inline from the header; **delete** (owner only).
- **File import** — `.txt`, `.md` / `.markdown`, `.docx`, **max 2 MB**. Creates a new document titled after the file. Markdown and Word formatting (headings, bold/italic, lists) is preserved; from Word, text colour, highlight and shading are kept too (fonts and font sizes are not).
- **Sharing** — owner picks another user and a permission (*Can edit* / *Can view*), sees who has access, changes roles, removes access. Self-shares and duplicates are rejected.
- **Server-side authorization** on every document read and write. Viewers get a read-only editor; direct API calls are checked too.
- Light / dark / system theme.

## Tech stack

Next.js 16 (App Router, Route Handlers, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · TipTap 3 (+ official extensions: text style, highlight, text align, sub/superscript, image, table, task list) · lucide-react icons · Prisma 6 · PostgreSQL · zod · marked · mammoth · Vitest.

## Prerequisites

- Node.js 20+ and npm
- PostgreSQL 14+ (local install or Docker)

## Local setup

```bash
npm install
```

Start Postgres if you don't have one running (Docker example):

```bash
docker run --name ajaia-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=ajaia_docs -p 5432:5432 -d postgres:16
```

Create `.env` from the example and adjust `DATABASE_URL` if needed:

```bash
cp .env.example .env
```

Apply migrations and seed the demo users:

```bash
npx prisma migrate dev
```

```bash
npx prisma db seed
```

Run the app at http://localhost:3000:

```bash
npm run dev
```

### Environment variables

| Name | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Only used on the server. |
| `APP_URL` | Optional. Public base URL used in password-reset links (e.g. `https://docs.example.com`). Defaults to the request origin. |
| `SEED_USER_PASSWORD` | Optional. Password given to the seeded demo accounts by `npx prisma db seed`; must meet the password rules. |

## Seeded test accounts

| Name | Username | Email |
|---|---|---|
| Alice Admin | alice | alice@ajaia.test |
| Bob Builder | bob | bob@ajaia.test |
| Carol Critic | carol | carol@ajaia.test |

No password is hard-coded. Either run the seed with `SEED_USER_PASSWORD` set (e.g. `SEED_USER_PASSWORD='…' npx prisma db seed`) to give all three that password, or create your own accounts on **Sign up**.

**Suggested walkthrough:** sign up two accounts (or use the seeded ones) → New document → format some text → Share with the other account (*Can view*) → Log out → sign in as the other account → the document is under "Shared with me" and opens read-only.

**Password reset:** no email provider is configured. In development (`npm run dev`) the reset link is printed in the server log as `[mail] Password reset for …`; in production the token is created but nothing is sent until a provider is added in `src/lib/mail.ts`.

## Supported import files

| Type | Notes |
|---|---|
| `.txt` | UTF-8. Blank lines become paragraphs. |
| `.md`, `.markdown` | GitHub-flavoured Markdown. Raw HTML inside Markdown is shown as text, not executed. |
| `.docx` | Converted with mammoth (headings, bold/italic, lists; images and complex layout are dropped). |

Max size 2 MB. Empty, unreadable and other file types are rejected with a message.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Vitest: unit tests + API integration tests (needs the database from `.env`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | `prisma generate` → `prisma migrate deploy` → `next build` |

The API integration tests create their own temporary users and documents and delete them afterwards.

## Deployment (Vercel + Neon, both free tiers)

1. `npx vercel link` (or import the project in the Vercel dashboard).
2. Vercel dashboard → *Storage* → *Create database* → **Neon** → connect to the project. This sets `DATABASE_URL`.
3. `npx vercel --prod`. The build runs `prisma migrate deploy`, so the schema is created automatically.
4. Seed production once from your machine: `DATABASE_URL="<neon url>" npx prisma db seed`.

Any host that runs Node and can reach Postgres works the same way: set `DATABASE_URL`, run `npm run build`, then `npm start`.

## Known limitations

- **Email delivery** for password reset isn't wired to a provider (see above). There is no email verification step, and no account blocking/deactivation.
- **Rate limits are in memory**, per server instance. On several instances or serverless they count separately; use a shared store (e.g. Redis) for a hard global limit.
- Existing accounts from before auth was added have no password until reset (or until seeded with `SEED_USER_PASSWORD`).
- **No real-time co-editing.** Saves are last-write-wins. If two people edit the same document at once, the later save overwrites the earlier one.
- One file per import. Images are stored inline (base64) in the document HTML, so they are capped at 500 KB each.
- View preferences (zoom, ruler, outline, print layout on/off) are saved per browser in localStorage; page setup, headers/footers and page numbers are saved per document.
- Paper size is US Letter only. A single block taller than a page (e.g. a huge image or a very long table row) overflows its page instead of splitting.
- On-screen pagination and exported files are laid out by different engines (browser vs Word/LibreOffice/pdfmake), so page breaks can fall in slightly different places; explicit page breaks match exactly.
- Export limits: PDF uses the bundled Roboto font for all text and can't place inline images inside a line of text; Markdown and plain text drop colours/fonts; EPUB is reflowable, so it has no headers/footers or fixed page numbers. xlsx/pptx export is not offered (not applicable to a text document).
- No comments or suggestion mode.
- Owners can share only with existing (seeded) users.

See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions and trade-offs.
