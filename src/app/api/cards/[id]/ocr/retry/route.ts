import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { canEditCard } from "@/lib/tenant";
import { logActivity } from "@/lib/audit";
import { runOcrForCardInBackground } from "@/lib/ocr/service";

type RouteContext = { params: Promise<{ id: string }> };

// POST /api/cards/:id/ocr/retry — OCRの再実行
export const POST = handleApi(async (_req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const card = await prisma.businessCard.findUnique({ where: { id } });
  if (!card || !canEditCard(user, card)) {
    return jsonError(404, "not_found", "名刺が見つからないか、権限がありません");
  }

  const running = await prisma.ocrJob.count({
    where: { cardId: id, status: { in: ["PENDING", "PROCESSING"] } },
  });
  if (running > 0) {
    return jsonError(409, "ocr_in_progress", "OCRが既に実行中です");
  }

  await prisma.businessCard.update({
    where: { id },
    data: { status: "PROCESSING" },
  });
  await logActivity({
    tenantId: user.tenantId,
    userId: user.id,
    action: "card.ocr_retry",
    targetType: "BusinessCard",
    targetId: id,
  });

  runOcrForCardInBackground(id);
  return NextResponse.json({ ok: true }, { status: 202 });
});
