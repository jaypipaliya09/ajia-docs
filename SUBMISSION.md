# Submission — Ajaia Docs

Lightweight collaborative document editor: create, format, autosave, import and share rich-text documents between seeded users.

- **Live URL:** _TBD_
- **Walkthrough video:** _TBD (also in `video.txt`)_

## Test accounts

No password. Choose the account on the sign-in page.

| Name | Email |
|---|---|
| Alice Admin | alice@ajaia.test |
| Bob Builder | bob@ajaia.test |
| Carol Critic | carol@ajaia.test |

## Completed

- Seeded-user sign-in and user switching
- Dashboard: My documents / Shared with me, owner, permission and last-modified shown, plus empty, loading and error states
- Create, rename, delete (owner) documents
- Rich-text editor: bold, italic, underline, H1–H3, bulleted and numbered lists, undo/redo
- Debounced autosave with status, retry, and an unsaved-changes warning; formatting persists after refresh
- Import `.txt` / `.md` / `.docx` (≤ 2 MB) into a new document
- Sharing with roles (Can edit / Can view): add, change role, remove; duplicate and self-share prevented
- Access enforced on the server for every read and write
- 28 automated tests (unit + API integration); lint, typecheck and build clean

## Included files

| File | Contents |
|---|---|
| `src/`, `prisma/`, `tests/`, config files | Source code (zip excludes `node_modules`, `.next` and `.env`) |
| `README.md` | Setup, run, test, deploy, limitations |
| `ARCHITECTURE.md` | Structure, data model, authorization, decisions, trade-offs, next steps |
| `AI_WORKFLOW.md` | How AI was used and how the work was verified |
| `SUBMISSION.md` | This file |
| `video.txt` | Walkthrough URL |
| `.env.example` | Required environment variables |

## Setup

See [README.md](README.md#local-setup).

## Known limitations

- Simulated authentication (cookie holds the user id)
- No real-time co-editing; last write wins
- Imports create new documents only; no export, images or attachments

## Next 2–4 hours

Stale-write detection on save, real auth, Markdown/PDF export or version history, a Playwright end-to-end test. Details in [ARCHITECTURE.md](ARCHITECTURE.md#with-another-24-hours).
