import { NextRequest, NextResponse } from "next/server";
import { handleApi } from "@/lib/api";
import { requireUser, requireRole } from "@/lib/auth/guard";
import { mergeCards } from "@/lib/cards/merge";
import { mergeSchema } from "@/lib/validation/card";

// POST /api/cards/merge — 重複名刺のマージ
export const POST = handleApi(async (req: NextRequest) => {
  const user = await requireUser();
  requireRole(user, ["ADMIN", "MEMBER"]);

  const body = mergeSchema.parse(await req.json());
  const target = await mergeCards({
    user,
    sourceCardId: body.sourceCardId,
    targetCardId: body.targetCardId,
    fieldOverrides: body.fieldOverrides,
  });

  return NextResponse.json({ card: target });
});
