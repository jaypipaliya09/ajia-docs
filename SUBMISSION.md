# Submission — Ajaia Docs

A lightweight collaborative rich-text document editor built with Next.js 16, React 19, TypeScript, TipTap 3, Prisma 6, and PostgreSQL. Users can create, format, paginate, import, export, and share documents with role-based permissions (`EDITOR` / `VIEWER`).

## Submission Links & Environment

- **Google Drive Folder (All Materials):** `PLACEHOLDER_GOOGLE_DRIVE_FOLDER_URL` _(replace with shared Drive folder link)_
- **Live Deployment:** https://ajia-docs.vercel.app/
- **Walkthrough Video:** See [`video.txt`](./video.txt) _(placeholder — add video link)_
- **Hosted PostgreSQL (`DATABASE_URL` / Neon):**

```text
postgresql://neondb_owner:npg_yHi1jvSuWcZ6@ep-green-tooth-aq9bw13m-pooler.c-8.us-east-1.aws.neon.tech/doc_workspace?sslmode=require&channel_binding=require
```

> **Note:** Keep `DATABASE_URL` server-side only (`.env` locally or hosting environment variables in Vercel). Never expose it in `NEXT_PUBLIC_*` variables.

## Credentials, Seeded Users & Reviewing Sharing Flows

No passwords are hard-coded in the repository. Passwordless legacy/unseeded accounts must be claimed via reset or seeded with `SEED_USER_PASSWORD`.

### Seeded Demo Accounts (`prisma/seed.ts`)

| Name | Username | Email | Password |
|---|---|---|---|
| Alice Admin | `alice` | `alice@ajaia.test` | Set via `SEED_USER_PASSWORD` when running `npx prisma db seed` |
| Bob Builder | `bob` | `bob@ajaia.test` | Set via `SEED_USER_PASSWORD` when running `npx prisma db seed` |
| Carol Critic | `carol` | `carol@ajaia.test` | Set via `SEED_USER_PASSWORD` when running `npx prisma db seed` |

Password rules require 8–64 characters with at least one uppercase letter, one lowercase letter, one number, and one special character (e.g., `ReviewPass1!`).

### Quick Sharing Flow Walkthrough (Live or Local)

1. Open `/signup` on https://ajia-docs.vercel.app/ (no email verification step is required) and register **User A** (or sign in as a seeded user if seeded with `SEED_USER_PASSWORD`).
2. Open a private/incognito window (or log out later) and register **User B** at `/signup`.
3. As **User A**, click **New document**, type and format content, and confirm the status reaches **All changes saved**.
4. Click **Share**, choose **User B** from the user picker, select **Can view** (or **Can edit**), and save.
5. Sign in as **User B** and verify the document appears under **Shared with me** with the matching permission badge:
   - **Can view:** editor opens in read-only mode; API `PATCH` / `DELETE` / share mutations return `403`.
   - **Can edit:** User B can edit content/title, while **Delete** and **Share** remain restricted to the owner (`403` for non-owners).

## Running the Project Locally

### Prerequisites

- Node.js 20+ and `npm`
- PostgreSQL 14+ (local Postgres, Docker, or the Neon database URL above)

### Setup Steps

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set `DATABASE_URL` to either a local Postgres instance or the Neon URL:

   ```env
   # Local Docker Postgres example:
   # DATABASE_URL="postgresql://postgres:postgres@localhost:5432/ajaia_docs"

   # Or connect to the provided Neon database:
   DATABASE_URL="postgresql://neondb_owner:npg_yHi1jvSuWcZ6@ep-green-tooth-aq9bw13m-pooler.c-8.us-east-1.aws.neon.tech/doc_workspace?sslmode=require&channel_binding=require"
   APP_URL="http://localhost:3000"
   SEED_USER_PASSWORD="ReviewPass1!"
   ```

   If you want an isolated local Postgres via Docker:

   ```bash
   docker run --name ajaia-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=ajaia_docs -p 5432:5432 -d postgres:16
   ```

3. **Run migrations and seed demo users:**

   ```bash
   npx prisma migrate dev
   SEED_USER_PASSWORD="ReviewPass1!" npx prisma db seed
   ```

   _(If pointing at an already-migrated Neon database, `npx prisma migrate deploy` applies pending migrations safely without resetting data.)_

4. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open http://localhost:3000 in your browser (unauthenticated visitors redirect to `/login`).

### Verification Commands

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm test            # Vitest unit + API integration suites (uses .env DATABASE_URL)
npm run build       # prisma generate && prisma migrate deploy && next build
```

## Feature Status

### What Is Working

- **Authentication & Accounts:** Sign up (`/signup`), sign in with username or email (`/login`), "Keep me signed in" (30-day vs 1-day server session), logout, and forgot/reset password flow (`/forgot-password`, `/reset-password`). Passwords use Node `scrypt`; sessions store SHA-256 token hashes in `HttpOnly`, `SameSite=Lax` cookies; endpoints enforce zod validation and in-memory rate limits.
- **Dashboard:** Displays **My documents** and **Shared with me** with owner name, permission badges, last-modified timestamps, inline empty/loading/error states, and light/dark/system theme toggle.
- **Document Lifecycle:** Create, inline rename, duplicate (**Make a copy**), and owner-only delete.
- **Rich-Text Editor (TipTap 3):** Google Docs-style menu bar and toolbar supporting paragraph styles (Normal, Title, Subtitle, H1–H6), font family & size, bold/italic/underline/strikethrough/sub/superscript, text & highlight colors, alignment, line spacing, indent/outdent, bulleted/numbered/checklist lists, links, tables, images (URL or upload ≤ 500 KB), horizontal rules, page breaks, find & replace, word count, document outline, ruler, and 50–200% zoom.
- **Print Layout, Headers/Footers & Page Numbers:** US Letter pagination with margins, rich-text headers/footers (including different first page), and computed page numbers persisted in `Document.pageSettings`.
- **Autosave:** Debounced (~800 ms) serialized saver with *Unsaved changes / Saving… / All changes saved / Save failed* indicators, retry action, and `beforeunload` warning.
- **Import & Export:** Import `.txt`, `.md`/`.markdown`, and `.docx` (≤ 2 MB) into new documents; export via **File → Download** to `.docx`, `.odt`, `.pdf`, `.rtf`, `.txt`, `.html`, `.md`, and `.epub`.
- **Sharing & Server Authorization:** Owner can share with existing users (`EDITOR` / `VIEWER`), update roles, or revoke access; self-shares and duplicate shares are rejected; `loadDocWithAccess` enforces permissions on every server page and API route.

### What Is Incomplete / Known Limitations

- **Real-Time Collaboration & Conflict Detection:** No WebSocket/CRDT co-editing or live cursors; saves are last-write-wins without stale-write version checks.
- **Email Delivery & Verification:** `src/lib/mail.ts` has no external SMTP/email provider wired up—development logs reset links to the server console, while production creates tokens without sending emails. There is no email verification on sign-up.
- **Rate Limiting Scope:** Rate limits (`src/lib/rate-limit.ts`) are stored in memory per server instance rather than a shared store (e.g., Redis).
- **Editor & Export Gaps:** Columns and comments are intentionally shown disabled rather than mocked; images are stored inline as base64 (500 KB max each, 5 MB HTML cap); pagination supports US Letter only and blocks taller than one page overflow rather than splitting; PDF export uses bundled Roboto and cannot place inline images inside a text line.
- **Sharing & Organization:** Sharing only targets already-registered users (dropdown picker) rather than email invites to unregistered users; no folders, dashboard search, or version history.

### What I Would Build Next (2–4 Hours)

1. **Optimistic Concurrency Control:** Send the document's `updatedAt` timestamp on `PATCH /api/documents/[id]` and return `409 Conflict` on stale writes, prompting the user to reload or review differences.
2. **Production Email & Shared Rate Limiting:** Wire `src/lib/mail.ts` to Resend/Postmark for password resets and email verification, and move rate-limit counters to Redis/Upstash for multi-instance serverless consistency.
3. **Version History Snapshots:** Record periodic document snapshots (e.g., at most one every few minutes or on major saves) with a read-only restore drawer.
4. **End-to-End Browser Tests & Dashboard Polish:** Add Playwright tests covering sign-up, document formatting, sharing, user switching, and read-only enforcement, plus dashboard search, sorting, and pagination.

## Server Authorization & Key API Routes

Every document route enforces access server-side via `loadDocWithAccess(id, userId)` (`src/lib/documents.ts`):

| Route | Purpose | Owner | Editor | Viewer | Other |
|---|---|---|---|---|---|
| `GET /api/documents/[id]` | Fetch document & shares | `200` | `200` | `200` | `403` |
| `PATCH /api/documents/[id]` | Save title, HTML content, or `pageSettings` | `200` | `200` | `403` | `403` |
| `DELETE /api/documents/[id]` | Delete document (cascades shares) | `204` | `403` | `403` | `403` |
| `POST /api/documents/[id]/copy` | Duplicate into caller's workspace | `201` | `201` | `201` | `403` |
| `GET / POST /api/documents/[id]/shares` | List or add share (`EDITOR` / `VIEWER`) | `200`/`201` | `200`/`403` | `200`/`403` | `403` |
| `PATCH / DELETE /api/documents/[id]/shares/[userId]` | Change role or remove share | `200`/`204` | `403` | `403` | `403` |
| `POST /api/import` | Upload `.txt` / `.md` / `.docx` (≤ 2 MB) | Creates new document (`201`) for signed-in user ||||
| `GET /api/users` | List other registered users for share picker | Returns non-self users (`200`) for signed-in user ||||

Auth endpoints live under `/api/auth/{signup,login,logout,availability,forgot-password,reset-password}`.

## Included Files

| Path | Purpose |
|---|---|
| `src/` | Next.js App Router pages, API route handlers, TipTap editor, auth, import/export, and access logic |
| `prisma/` | Prisma schema (`User`, `Session`, `PasswordResetToken`, `Document`, `DocumentShare`), migrations, and `seed.ts` |
| `tests/` | Vitest unit and API integration tests |
| `README.md` | Full project overview, setup, and deployment notes |
| `ARCHITECTURE.md` | Data model, authorization matrix, pagination/export design, and trade-offs |
| `AI_WORKFLOW.md` | Notes on AI-assisted workflow and verification |
| `SUBMISSION.md` | This submission summary |
| `video.txt` | Walkthrough video link placeholder |
| `.env.example` | Required and optional environment variable template |
