/**
 * Integration test: calls the real route handlers against the configured database.
 * Only the cookie store from next/headers is mocked, to act as a given user.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentToken: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "ajaia_session" && currentToken ? { name, value: currentToken } : undefined),
  }),
}));

const { prisma } = await import("@/lib/db");
const { issueSession } = await import("@/lib/auth");
const docRoute = await import("@/app/api/documents/[id]/route");
const sharesRoute = await import("@/app/api/documents/[id]/shares/route");
const importRoute = await import("@/app/api/import/route");
const copyRoute = await import("@/app/api/documents/[id]/copy/route");

const tag = `test-${Date.now()}`;
let owner: { id: string };
let editor: { id: string };
let stranger: { id: string };
let docId: string;

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (method: string, body: unknown) =>
  new Request("http://test", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const tokens = new Map<string, string>();
/** Act as a user with a real session token (the cookie value the browser would send). */
const as = (user: { id: string } | undefined) => {
  currentToken = user ? tokens.get(user.id) : undefined;
};

beforeAll(async () => {
  [owner, editor, stranger] = await Promise.all(
    ["owner", "editor", "stranger"].map((n) =>
      prisma.user.create({
        data: { name: `${n} ${tag}`, username: `${n.slice(0, 3)}_${Date.now().toString(36)}_${n.length}`, email: `${n}-${tag}@example.test` },
      }),
    ),
  );
  for (const u of [owner, editor, stranger]) tokens.set(u.id, (await issueSession(u.id, 60_000)).token);
});

beforeEach(async () => {
  const doc = await prisma.document.create({
    data: { ownerId: owner.id, title: "Private plan", content: "<p><strong>secret</strong></p>" },
  });
  docId = doc.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { contains: tag } } }); // cascades docs + shares
  await prisma.$disconnect();
});

describe("document access over the API", () => {
  it("returns 401 when signed out", async () => {
    as(undefined);
    const res = await docRoute.GET(new Request("http://test"), ctx(docId));
    expect(res.status).toBe(401);
  });

  it("blocks a user without a share from reading or modifying", async () => {
    as(stranger);
    expect((await docRoute.GET(new Request("http://test"), ctx(docId))).status).toBe(403);
    expect((await docRoute.PATCH(json("PATCH", { content: "<p>pwned</p>" }), ctx(docId))).status).toBe(403);
    expect((await docRoute.DELETE(new Request("http://test"), ctx(docId))).status).toBe(403);

    const unchanged = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(unchanged.content).toBe("<p><strong>secret</strong></p>");
  });

  it("lets the owner rename and edit, preserving rich-text HTML", async () => {
    as(owner);
    const res = await docRoute.PATCH(
      json("PATCH", { title: "Renamed", content: "<h1>Hi</h1><ul><li><p><u>x</u></p></li></ul>" }),
      ctx(docId),
    );
    expect(res.status).toBe(200);

    const reread = await docRoute.GET(new Request("http://test"), ctx(docId));
    const body = await reread.json();
    expect(body.document.title).toBe("Renamed");
    expect(body.document.content).toBe("<h1>Hi</h1><ul><li><p><u>x</u></p></li></ul>");
  });

  it("persists page settings (layout, header/footer, page numbers) and rejects invalid ones", async () => {
    as(owner);
    const pageSettings = {
      orientation: "landscape",
      margins: { top: 1, right: 0.75, bottom: 1, left: 0.75 },
      pageColor: "#fff7f7",
      header: { html: "<p><strong>Acme</strong></p>", firstHtml: "<p>Cover</p>", distance: 0.4 },
      footer: { html: "<p>Confidential</p>", firstHtml: "", distance: 0.5 },
      differentFirstPage: true,
      pageNumbers: { enabled: true, position: "top-right", startAt: 4, showOnFirstPage: false },
    };
    expect((await docRoute.PATCH(json("PATCH", { pageSettings }), ctx(docId))).status).toBe(200);
    const stored = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(stored.pageSettings).toEqual(pageSettings);

    const bad = { ...pageSettings, pageNumbers: { ...pageSettings.pageNumbers, position: "middle" } };
    expect((await docRoute.PATCH(json("PATCH", { pageSettings: bad }), ctx(docId))).status).toBe(400);
    as(stranger);
    expect((await docRoute.PATCH(json("PATCH", { pageSettings }), ctx(docId))).status).toBe(403);
  });

  it("rejects an empty title", async () => {
    as(owner);
    const res = await docRoute.PATCH(json("PATCH", { title: "   " }), ctx(docId));
    expect(res.status).toBe(400);
  });
});

describe("sharing over the API", () => {
  it("owner shares; recipient can then read and (as editor) write", async () => {
    as(owner);
    const shared = await sharesRoute.POST(json("POST", { userId: editor.id, role: "EDITOR" }), ctx(docId));
    expect(shared.status).toBe(201);

    as(editor);
    expect((await docRoute.GET(new Request("http://test"), ctx(docId))).status).toBe(200);
    expect((await docRoute.PATCH(json("PATCH", { content: "<p>edit</p>" }), ctx(docId))).status).toBe(200);
    expect((await docRoute.DELETE(new Request("http://test"), ctx(docId))).status).toBe(403);
  });

  it("viewer can read but not write", async () => {
    as(owner);
    await sharesRoute.POST(json("POST", { userId: editor.id, role: "VIEWER" }), ctx(docId));

    as(editor);
    expect((await docRoute.GET(new Request("http://test"), ctx(docId))).status).toBe(200);
    expect((await docRoute.PATCH(json("PATCH", { content: "<p>no</p>" }), ctx(docId))).status).toBe(403);
  });

  it("prevents duplicate shares, self-shares and sharing by non-owners", async () => {
    as(owner);
    await sharesRoute.POST(json("POST", { userId: editor.id }), ctx(docId));
    expect((await sharesRoute.POST(json("POST", { userId: editor.id }), ctx(docId))).status).toBe(409);
    expect((await sharesRoute.POST(json("POST", { userId: owner.id }), ctx(docId))).status).toBe(400);
    expect((await sharesRoute.POST(json("POST", { userId: "no-such-user" }), ctx(docId))).status).toBe(404);
    expect(await prisma.documentShare.count({ where: { documentId: docId } })).toBe(1);

    as(editor);
    expect((await sharesRoute.POST(json("POST", { userId: stranger.id }), ctx(docId))).status).toBe(403);
  });
});

describe("file import over the API", () => {
  const upload = (name: string, content: string) => {
    const form = new FormData();
    form.append("file", new File([content], name));
    return new Request("http://test", { method: "POST", body: form });
  };

  it("creates an owned document from Markdown with the filename as title", async () => {
    as(owner);
    const res = await importRoute.POST(upload("Meeting notes.md", "# Agenda\n\n- **one**\n- two"));
    expect(res.status).toBe(201);
    const { document } = await res.json();
    const saved = await prisma.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(saved.ownerId).toBe(owner.id);
    expect(saved.title).toBe("Meeting notes");
    expect(saved.content).toContain("<h1>Agenda</h1>");
    expect(saved.content).toContain("<strong>one</strong>");
  });

  it("rejects unsupported and empty files", async () => {
    as(owner);
    expect((await importRoute.POST(upload("image.png", "x"))).status).toBe(415);
    expect((await importRoute.POST(upload("empty.txt", ""))).status).toBe(400);
  });
});

describe("make a copy over the API", () => {
  it("gives a reader their own copy and blocks strangers", async () => {
    as(owner);
    await sharesRoute.POST(json("POST", { userId: editor.id, role: "VIEWER" }), ctx(docId));

    as(editor);
    const res = await copyRoute.POST(new Request("http://test", { method: "POST" }), ctx(docId));
    expect(res.status).toBe(201);
    const { document } = await res.json();
    const copy = await prisma.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(copy.ownerId).toBe(editor.id);
    expect(copy.title).toBe("Copy of Private plan");
    expect(copy.content).toBe("<p><strong>secret</strong></p>");

    as(stranger);
    expect((await copyRoute.POST(new Request("http://test", { method: "POST" }), ctx(docId))).status).toBe(403);
  });
});
