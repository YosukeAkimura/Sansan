import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { canViewCard } from "@/lib/tenant";

type RouteContext = { params: Promise<{ id: string }> };

// GET /api/cards/:id/ocr — OCRジョブの履歴・状態（アップロード後のポーリング用）
export const GET = handleApi(async (_req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const card = await prisma.businessCard.findUnique({ where: { id } });
  if (!card || !canViewCard(user, card)) {
    return jsonError(404, "not_found", "名刺が見つかりません");
  }

  const jobs = await prisma.ocrJob.findMany({
    where: { cardId: id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      provider: true,
      status: true,
      error: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ cardStatus: card.status, jobs });
});
