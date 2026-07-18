import { describe, expect, it } from "vitest";
import { canEditCard, canViewCard, visibleCardWhere } from "@/lib/tenant";

const admin = { id: "u-admin", tenantId: "t1", role: "ADMIN" as const };
const member = { id: "u-member", tenantId: "t1", role: "MEMBER" as const };
const viewer = { id: "u-viewer", tenantId: "t1", role: "VIEWER" as const };

function card(overrides: Partial<Parameters<typeof canViewCard>[1]> = {}) {
  return {
    tenantId: "t1",
    ownerId: "u-member",
    visibility: "PRIVATE" as const,
    deletedAt: null,
    ...overrides,
  };
}

describe("visibleCardWhere", () => {
  it("ADMIN はテナント内すべて（削除済み除く）", () => {
    expect(visibleCardWhere(admin)).toEqual({ tenantId: "t1", deletedAt: null });
  });

  it("MEMBER は共有 or 自分の名刺のみ", () => {
    const where = visibleCardWhere(member);
    expect(where.tenantId).toBe("t1");
    expect(where.OR).toEqual([{ visibility: "TENANT" }, { ownerId: "u-member" }]);
  });
});

describe("canViewCard", () => {
  it("所有者は自分の PRIVATE 名刺を閲覧できる", () => {
    expect(canViewCard(member, card())).toBe(true);
  });

  it("他人の PRIVATE 名刺は閲覧できない", () => {
    expect(canViewCard(viewer, card())).toBe(false);
  });

  it("ADMIN は他人の PRIVATE 名刺も閲覧できる", () => {
    expect(canViewCard(admin, card())).toBe(true);
  });

  it("TENANT 共有名刺は全員閲覧できる", () => {
    expect(canViewCard(viewer, card({ visibility: "TENANT" }))).toBe(true);
  });

  it("別テナントの名刺は ADMIN でも閲覧できない", () => {
    expect(canViewCard(admin, card({ tenantId: "t2" }))).toBe(false);
  });

  it("削除済みの名刺は閲覧できない", () => {
    expect(canViewCard(admin, card({ deletedAt: new Date() }))).toBe(false);
  });
});

describe("canEditCard", () => {
  it("MEMBER は自分の名刺を編集できる", () => {
    expect(canEditCard(member, card())).toBe(true);
  });

  it("MEMBER は他人の名刺（共有でも）を編集できない", () => {
    expect(canEditCard(member, card({ ownerId: "u-other", visibility: "TENANT" }))).toBe(false);
  });

  it("VIEWER は自分名義でも編集できない", () => {
    expect(canEditCard(viewer, card({ ownerId: "u-viewer" }))).toBe(false);
  });

  it("ADMIN は全名刺を編集できる", () => {
    expect(canEditCard(admin, card({ ownerId: "u-other" }))).toBe(true);
  });

  it("別テナントは編集できない", () => {
    expect(canEditCard(admin, card({ tenantId: "t2" }))).toBe(false);
  });
});
