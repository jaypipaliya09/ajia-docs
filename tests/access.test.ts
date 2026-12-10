import { describe, expect, it } from "vitest";
import { canEdit, getAccess } from "@/lib/access";
import { checkShareRequest } from "@/lib/sharing";

const doc = {
  ownerId: "alice",
  shares: [
    { userId: "bob", role: "EDITOR" as const },
    { userId: "carol", role: "VIEWER" as const },
  ],
};

describe("getAccess", () => {
  it("gives the owner owner access", () => {
    expect(getAccess("alice", doc)).toBe("owner");
  });

  it("maps share roles", () => {
    expect(getAccess("bob", doc)).toBe("EDITOR");
    expect(getAccess("carol", doc)).toBe("VIEWER");
  });

  it("denies users without a share", () => {
    expect(getAccess("dave", doc)).toBeNull();
  });
});

describe("canEdit", () => {
  it("allows owners and editors only", () => {
    expect(canEdit("owner")).toBe(true);
    expect(canEdit("EDITOR")).toBe(true);
    expect(canEdit("VIEWER")).toBe(false);
    expect(canEdit(null)).toBe(false);
  });
});

describe("checkShareRequest", () => {
  const base = { ownerId: "alice", existingShareUserIds: ["bob"] };

  it("allows the owner to share with a new user", () => {
    expect(checkShareRequest({ ...base, access: "owner", targetUserId: "carol" })).toBeNull();
  });

  it("rejects non-owners, even editors", () => {
    expect(checkShareRequest({ ...base, access: "EDITOR", targetUserId: "carol" })?.status).toBe(403);
  });

  it("rejects sharing with yourself", () => {
    expect(checkShareRequest({ ...base, access: "owner", targetUserId: "alice" })?.status).toBe(400);
  });

  it("rejects duplicate shares", () => {
    expect(checkShareRequest({ ...base, access: "owner", targetUserId: "bob" })?.status).toBe(409);
  });
});
