# Architecture

## Shape of the app

One Next.js 16 project holds the UI and the API.

```
src/
  app/
    login/                 Seeded-user picker + login/logout Server Actions
    page.tsx               Dashboard (Server Component)
    actions.ts             "New document" Server Action
    docs/[id]/page.tsx     Loads doc + access on the server, renders the client editor
    api/
      documents/[id]                  GET / PATCH / DELETE
      documents/[id]/copy             POST -> caller's own copy
      documents/[id]/shares           GET / POST
      documents/[id]/shares/[userId]  PATCH (role) / DELETE
      import                          POST multipart -> new document
      users                           GET other users
  components/              Client components: document editor shell, share dialog, import button
    editor/
      extensions/          TipTap extension set (one instance per editor) + custom
                           block-format (styles, line height, indent), page-break, search
      menu-bar.tsx         File … Help menus
      formatting-toolbar.tsx
      dialogs.tsx          Find & replace, word count, page setup, preferences, …
      editor-actions.ts    Shared commands + useFormattingState (active states)
      view-prefs.ts        Zoom / ruler / outline / page setup in localStorage
  lib/
    access.ts              Pure permission rules (owner / EDITOR / VIEWER)
    documents.ts           requireUser, loadDocWithAccess (the single access gate), queries
    sharing.ts             Share rules (pure) + share queries
    import.ts              File validation and txt/md/docx -> HTML conversion
    autosave.ts            Debounced, serialized saver (framework-free, unit-tested)
    validation.ts          zod schemas
    http.ts                HttpError + withErrors -> consistent { error } JSON responses
prisma/                    Schema, migration, seed
tests/                     Vitest unit + API integration tests
```

**Server** — Server Components read data directly through `lib/` for first paint. Route Handlers serve mutations from the client (autosave, sharing, import). Server Actions handle form posts that end in a redirect (login, logout, new document).

**Client** — only the interactive parts are client components: the TipTap editor, its menu bar and toolbar, the share dialog, the import button and the theme toggle.

## Data model

```
User (id, name, username unique, email unique, passwordHash?, createdAt)
Session (id, tokenHash unique, userId -> User, expiresAt)
PasswordResetToken (id, tokenHash unique, userId -> User, expiresAt, usedAt?)
Document (id, title, content, pageSettings Json?, ownerId -> User, createdAt, updatedAt)   index(ownerId)
DocumentShare (id, documentId -> Document, userId -> User, role, createdAt)
               unique(documentId, userId)   index(userId)
Role = VIEWER | EDITOR
```

- Ownership is a column on `Document`, not a share row. That keeps "the owner" a single fact that cannot be removed or duplicated.
- `unique(documentId, userId)` is the real guard against duplicate shares, including two requests racing. The API turns the constraint error into a `409`.
- Cascade deletes: removing a document removes its shares.

## Document content

Content is stored as an **HTML string** produced by TipTap (`editor.getHTML()`).

- TipTap loads it back without loss, so formatting survives refresh.
- Imports convert straight to HTML (marked for Markdown, mammoth for .docx).
- The app never renders stored HTML with `dangerouslySetInnerHTML`. It is only loaded into TipTap, which parses it against its schema and drops anything it doesn't know (scripts, event handlers, unknown tags).
- Raw HTML inside imported Markdown is escaped at import time as a second layer.

TipTap JSON would be more structured, but HTML is easier to inspect, import and export, and is enough at this scale.

## Pages, headers, footers, page numbers

- `Document.pageSettings` (JSON, validated by `lib/page-settings.ts` with zod) holds orientation, margins, page color, header/footer HTML (default and first page), their distance from the edge, "different first page", and page-number options. Missing or invalid stored values fall back to defaults.
- **Pagination** (`components/editor/extensions/pagination.ts`): after each change the extension measures every breakable block (paragraphs, list items, table, images, page breaks) in one animation frame, runs the pure `computePageLayout` (`pagination-layout.ts`, unit-tested), and inserts spacer *decorations* so the next block starts at the top of the next page's content area. The document itself is unchanged; there is still one editor instance. A page-break node forces the next block onto a new page.
- `paged-document.tsx` draws the page sheets, headers, footers and page numbers behind/above the body. If a header or footer is taller than the margin, the body area shrinks so text never sits under it.
- Header/footer editing uses a small separate TipTap instance mounted only while a header/footer is being edited (like Google Docs' separate header area); the toolbar switches to it. Stored header/footer HTML is re-parsed through the editor schema (`safe-html.ts`) before it is rendered outside an editor.
- Page numbers are computed from the page index (`pageNumberFor`) when drawing, and emitted as native page-number fields in DOCX/ODT/RTF and from pdfmake's page callback in PDF.

## Export

`lib/export/` has one module per format, all reading the same ProseMirror JSON (`editor.getJSON()`) plus `pageSettings` through shared helpers in `model.ts`. `formats.ts` lists only formats with a converter and loads each converter on demand (so `docx`/`pdfmake` are downloaded only when used). Before a file is offered, `assertValidOutput` rejects empty output and checks the format's signature (zip, `%PDF-`, balanced RTF). Images are re-encoded to PNG/JPEG via a canvas in the browser; images that can't be read (cross-origin) are skipped.

| Format | Library | Page layout | Header/footer, first page | Page numbers |
|---|---|---|---|---|
| DOCX | `docx` | size, orientation, margins | yes | `PAGE` field, start number |
| ODT | JSZip + hand-written ODF XML | yes | yes | `text:page-number` |
| PDF | pdfmake | yes | yes | per page |
| RTF | hand-written | yes | yes | `PAGE` field, start number |
| HTML | – | `@page` for printing | first/default header shown once | – |
| EPUB | JSZip | reflowable | – | – |
| MD / TXT | – | – | – | – |

## Authorization

Every document read or write goes through `loadDocWithAccess(docId, userId)` in `lib/documents.ts`. It returns `404` if the document doesn't exist and `403` if the user is neither owner nor sharee. Each handler then checks the specific permission:

| Action | Owner | Editor | Viewer | Others |
|---|---|---|---|---|
| Read | ✓ | ✓ | ✓ | 403 |
| Edit title/content | ✓ | ✓ | 403 | 403 |
| Delete | ✓ | 403 | 403 | 403 |
| Share / change role / unshare | ✓ | 403 | 403 | 403 |

The UI hides controls to match, but the server is the source of truth. `tests/api-authorization.test.ts` calls the real route handlers as different users to prove it.

## Authentication

- **Accounts** (`lib/accounts.ts`): usernames and emails are normalised (trimmed, lowercase) and unique at the database level; a sign-up race surfaces as a `409` from the unique index. Passwords are hashed with **scrypt** (`lib/password.ts`, Node's built-in, memory-hard; `scrypt$N$r$p$salt$hash` so parameters can change). No password or hash is ever returned by an API.
- **Validation** (`lib/auth-validation.ts`): one set of zod schemas used by the forms for instant feedback and by the API routes as the source of truth. Responses use `{ error, fields }` so the form shows each message under its field.
- **Sessions** (`lib/auth.ts`): a random 256-bit token in an `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie; only its SHA-256 hash is stored in `Session`. "Keep me signed in" = 30-day persistent cookie, otherwise a browser-session cookie with a 1-day server expiry. Logout deletes the row, so a copied cookie stops working. `getCurrentUser()` is the single entry point used by every page and API route.
- **Login** accepts username or email; unknown accounts still run a hash check and get the same message as a wrong password, so responses don't reveal who is registered.
- **Password reset**: one-time token (hash stored), 1-hour expiry, only the newest link works, claimed atomically, and a successful reset ends all of that user's sessions. The forgot-password response is identical whether or not the email exists. Links use `APP_URL` when set rather than trusting the `Host` header.
- **Rate limiting** (`lib/rate-limit.ts`): fixed windows per IP on every auth route, plus per-account limits on login and per-email limits on reset requests. In-memory, so per instance.
- **Route protection**: `src/proxy.ts` (Next 16's renamed middleware) redirects page requests without a session cookie to `/login?next=…`. That's only a fast path — the real check (valid, unexpired session in the database) runs in every page and API route. `next` is limited to same-site relative paths.
- Availability endpoints (`/api/auth/availability`) necessarily reveal whether a username/email is taken; they are rate-limited.

## Saving

`lib/autosave.ts` merges edits into one pending patch and sends it 800 ms after the last keystroke. Only one request is in flight at a time; edits made during a save go out right after it. A failed save keeps its patch and retries with the next edit or on "Retry now". The header shows the status, and the browser warns before closing with unsaved edits. Leaving via the back link waits for the pending save.

Concurrency is **last-write-wins**. Real-time collaboration (CRDT/OT over WebSockets) was out of scope.

## Key decisions

| Decision | Why |
|---|---|
| Next.js full-stack, one repo | UI and API in one deployable; fastest path under a timebox |
| TipTap (StarterKit) | Mature ProseMirror editor; every required format out of the box |
| Official TipTap extensions + small custom ones | Colors, tables, images etc. come from maintained packages; paragraph styles, line height, indent, page break and find/replace are ~small custom extensions that store their state as HTML attributes, so the existing `content` column needs no schema change |
| One menu bar + one toolbar driving one editor | Both call the same command helpers (`editor-actions.ts`) and read state through `useEditorState` selectors, so active states stay in sync and no second editor is created |
| Unsupported features disabled, not faked | Columns and comments need real data models; showing them as working would mislead |
| Custom pagination instead of `tiptap-pagination-plus` | That library takes headers as raw HTML strings (injection risk), supports only left/right slots and needs its own table extensions. A small measured-spacer extension reuses our schema, keeps one editor and is testable |
| Page settings as one JSON column | One migration, validated by zod, copied with "Make a copy"; no join needed |
| Images as base64 data URLs | No file storage service needed; capped at 500 KB per image and 5 MB of HTML per document |
| Prisma 6 + PostgreSQL | Typed queries, migrations; Postgres runs locally and on free hosted tiers (Neon) |
| Own session auth (no Auth.js / no new dependency) | Credentials + DB sessions fit the existing Prisma/route-handler setup with ~400 lines, scrypt is built into Node, and every rule is unit/integration tested |
| Viewer/Editor roles | Nearly free once sharing exists, and a natural product need |
| Share picker is a user dropdown | Spec says "select another existing user"; avoids typo'd emails |
| Pure rule functions (`getAccess`, `checkShareRequest`, `validateImportFile`, autosaver) | Fast unit tests without a database or browser |

## Deliberately not built

Real-time co-editing, presence, comments, suggestion mode, version history, real authentication, sharing by invite or email with non-users, image hosting (images are inline), folders, dashboard search.

## With another 2–4 hours

1. Conflict detection: send `updatedAt` with each save and reject stale writes (`409`), then offer reload or merge. This is the main data-loss risk today.
2. Email delivery (reset links, verification) through a provider, and a shared rate-limit store.
3. Simple version history (a snapshot on each save, at most one per N minutes).
4. Playwright end-to-end test of the main flow: create, format, share, switch user, read-only view.
5. Dashboard search and sorting; document list pagination.
