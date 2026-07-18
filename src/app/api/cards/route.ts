import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { handleApi, parsePagination } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { visibleCardWhere } from "@/lib/tenant";
import { cardListQuerySchema } from "@/lib/validation/card";

// GET /api/cards — 名刺一覧（可視範囲のみ、検索・フィルタ・ページネーション）
export const GET = handleApi(async (req: NextRequest) => {
  const user = await requireUser();
  const sp = req.nextUrl.searchParams;
  const query = cardListQuerySchema.parse({
    q: sp.get("q") ?? undefined,
    status: sp.get("status") ?? undefined,
    ownerId: sp.get("ownerId") ?? undefined,
    visibility: sp.get("visibility") ?? undefined,
    sort: sp.get("sort") ?? undefined,
    order: sp.get("order") ?? undefined,
  });
  const { page, limit, skip } = parsePagination(sp);

  const where: Prisma.BusinessCardWhereInput = {
    AND: [
      visibleCardWhere(user),
      query.status ? { status: query.status } : {},
      query.ownerId ? { ownerId: query.ownerId } : {},
      query.visibility ? { visibility: query.visibility } : {},
      query.q
        ? {
            OR: [
              { fullName: { contains: query.q, mode: "insensitive" } },
              { companyName: { contains: query.q, mode: "insensitive" } },
              { email: { contains: query.q, mode: "insensitive" } },
              { title: { contains: query.q, mode: "insensitive" } },
              { rawText: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };

  const [total, items] = await Promise.all([
    prisma.businessCard.count({ where }),
    prisma.businessCard.findMany({
      where,
      orderBy: { [query.sort]: query.order },
      skip,
      take: limit,
      select: {
        id: true,
        fullName: true,
        companyName: true,
        departmentName: true,
        title: true,
        email: true,
        status: true,
        visibility: true,
        createdAt: true,
        owner: { select: { id: true, name: true } },
        images: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { id: true },
        },
      },
    }),
  ]);

  return NextResponse.json({ items, total, page, limit });
});
