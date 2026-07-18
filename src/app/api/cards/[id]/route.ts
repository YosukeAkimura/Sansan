import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { canEditCard, canViewCard } from "@/lib/tenant";
import { logActivity } from "@/lib/audit";
import { detectDuplicatesForCard } from "@/lib/duplicates/detector";
import { cardUpdateSchema } from "@/lib/validation/card";

type RouteContext = { params: Promise<{ id: string }> };

async function loadCard(id: string) {
  return prisma.businessCard.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true } },
      images: { orderBy: { createdAt: "asc" }, select: { id: true, side: true, mimeType: true } },
      tags: { include: { tag: true } },
    },
  });
}

// GET /api/cards/:id — 名刺詳細（重複候補の件数付き）
export const GET = handleApi(async (_req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const card = await loadCard(id);
  if (!card || !canViewCard(user, card)) {
    return jsonError(404, "not_found", "名刺が見つかりません");
  }

  const pendingDuplicates = await prisma.duplicateCandidate.count({
    where: {
      status: "PENDING",
      OR: [{ cardAId: card.id }, { cardBId: card.id }],
    },
  });

  return NextResponse.json({
    card: { ...card, canEdit: canEditCard(user, card) },
    pendingDuplicates,
  });
});

// PATCH /api/cards/:id — 項目修正・確認・visibility変更
export const PATCH = handleApi(async (req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const card = await prisma.businessCard.findUnique({ where: { id } });
  if (!card || !canViewCard(user, card)) {
    return jsonError(404, "not_found", "名刺が見つかりません");
  }
  if (!canEditCard(user, card)) {
    return jsonError(403, "forbidden", "この名刺を編集する権限がありません");
  }

  const body = cardUpdateSchema.parse(await req.json());
  const { confirm, ...fields } = body;

  const updated = await prisma.businessCard.update({
    where: { id },
    data: {
      ...fields,
      ...(confirm ? { status: "CONFIRMED" } : {}),
    },
  });

  await logActivity({
    tenantId: user.tenantId,
    userId: user.id,
    action: confirm ? "card.confirm" : "card.update",
    targetType: "BusinessCard",
    targetId: id,
    metadata: { changedFields: Object.keys(fields) },
  });

  // 氏名・会社名・メール等が変わった可能性があるので重複を再検出
  await detectDuplicatesForCard(id);

  const reloaded = await loadCard(id);
  return NextResponse.json({ card: { ...reloaded, canEdit: true }, updatedAt: updated.updatedAt });
});

// DELETE /api/cards/:id — 論理削除
export const DELETE = handleApi(async (_req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const card = await prisma.businessCard.findUnique({ where: { id } });
  if (!card || !canViewCard(user, card)) {
    return jsonError(404, "not_found", "名刺が見つかりません");
  }
  if (!canEditCard(user, card)) {
    return jsonError(403, "forbidden", "この名刺を削除する権限がありません");
  }

  await prisma.businessCard.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
  await logActivity({
    tenantId: user.tenantId,
    userId: user.id,
    action: "card.delete",
    targetType: "BusinessCard",
    targetId: id,
  });

  return NextResponse.json({ ok: true });
});
