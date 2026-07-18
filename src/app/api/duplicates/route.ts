import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, parsePagination } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { canViewCard } from "@/lib/tenant";

const cardSelect = {
  id: true,
  tenantId: true,
  ownerId: true,
  visibility: true,
  deletedAt: true,
  fullName: true,
  companyName: true,
  departmentName: true,
  title: true,
  email: true,
  phone: true,
  mobile: true,
  status: true,
  createdAt: true,
  owner: { select: { id: true, name: true } },
  images: { orderBy: { createdAt: "asc" as const }, take: 1, select: { id: true } },
} as const;

// GET /api/duplicates — 重複候補一覧（両方のカードが可視のものだけ返す）
export const GET = handleApi(async (req: NextRequest) => {
  const user = await requireUser();
  const sp = req.nextUrl.searchParams;
  const status = (sp.get("status") ?? "PENDING") as "PENDING" | "MERGED" | "DISMISSED";
  const { page, limit, skip } = parsePagination(sp);

  const candidates = await prisma.duplicateCandidate.findMany({
    where: {
      tenantId: user.tenantId,
      status,
      cardA: { deletedAt: null },
      cardB: { deletedAt: null },
    },
    include: {
      cardA: { select: cardSelect },
      cardB: { select: cardSelect },
    },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
    skip,
    take: limit + 1, // 可視フィルタ後の「次ページあり」判定用に1件多め
  });

  // 可視範囲外のカードを含むペアは除外（件数はページ内フィルタ後のもの）
  const visible = candidates.filter(
    (c) => canViewCard(user, c.cardA) && canViewCard(user, c.cardB)
  );
  const hasMore = candidates.length > limit;

  return NextResponse.json({
    items: visible.slice(0, limit).map((c) => ({
      id: c.id,
      score: c.score,
      reason: c.reason,
      status: c.status,
      createdAt: c.createdAt,
      cardA: c.cardA,
      cardB: c.cardB,
    })),
    page,
    limit,
    hasMore,
  });
});
