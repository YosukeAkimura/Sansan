import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { canEditCard, canViewCard } from "@/lib/tenant";
import { logActivity } from "@/lib/audit";

type RouteContext = { params: Promise<{ id: string }> };

// POST /api/duplicates/:id/dismiss — 「重複ではない」と判断
export const POST = handleApi(async (_req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const candidate = await prisma.duplicateCandidate.findUnique({
    where: { id },
    include: { cardA: true, cardB: true },
  });
  if (
    !candidate ||
    candidate.tenantId !== user.tenantId ||
    !canViewCard(user, candidate.cardA) ||
    !canViewCard(user, candidate.cardB)
  ) {
    return jsonError(404, "not_found", "重複候補が見つかりません");
  }
  if (candidate.status !== "PENDING") {
    return jsonError(409, "already_resolved", "この重複候補は既に処理済みです");
  }
  // どちらかのカードの編集権限があれば却下できる
  if (!canEditCard(user, candidate.cardA) && !canEditCard(user, candidate.cardB)) {
    return jsonError(403, "forbidden", "この操作を行う権限がありません");
  }

  await prisma.duplicateCandidate.update({
    where: { id },
    data: { status: "DISMISSED", resolvedById: user.id, resolvedAt: new Date() },
  });
  await logActivity({
    tenantId: user.tenantId,
    userId: user.id,
    action: "duplicate.dismiss",
    targetType: "DuplicateCandidate",
    targetId: id,
  });

  return NextResponse.json({ ok: true });
});
