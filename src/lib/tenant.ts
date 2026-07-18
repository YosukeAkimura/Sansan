import type { Prisma } from "@prisma/client";

// テナントスコープと名刺の可視範囲を一元管理する。
// 各API・ページはここのヘルパーを必ず経由し、直接 where を書かない。

export interface ScopedUser {
  id: string;
  tenantId: string;
  role: "ADMIN" | "MEMBER" | "VIEWER";
}

export interface CardAccessTarget {
  tenantId: string;
  ownerId: string;
  visibility: "PRIVATE" | "TENANT";
  deletedAt: Date | null;
}

/**
 * 可視範囲: 同一テナント かつ 未削除 かつ
 * （組織共有 or 自分が所有者 or ADMIN）
 */
export function visibleCardWhere(user: ScopedUser): Prisma.BusinessCardWhereInput {
  const base: Prisma.BusinessCardWhereInput = {
    tenantId: user.tenantId,
    deletedAt: null,
  };
  if (user.role === "ADMIN") return base;
  return {
    ...base,
    OR: [{ visibility: "TENANT" }, { ownerId: user.id }],
  };
}

export function canViewCard(user: ScopedUser, card: CardAccessTarget): boolean {
  if (card.tenantId !== user.tenantId || card.deletedAt !== null) return false;
  if (user.role === "ADMIN") return true;
  return card.visibility === "TENANT" || card.ownerId === user.id;
}

/** 編集・削除: ADMIN は全名刺、MEMBER は自分の名刺のみ、VIEWER は不可 */
export function canEditCard(user: ScopedUser, card: CardAccessTarget): boolean {
  if (card.tenantId !== user.tenantId || card.deletedAt !== null) return false;
  if (user.role === "ADMIN") return true;
  if (user.role === "VIEWER") return false;
  return card.ownerId === user.id;
}
