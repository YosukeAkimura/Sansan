import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";
import { canViewCard } from "@/lib/tenant";
import { getStorage } from "@/lib/storage";

type RouteContext = { params: Promise<{ id: string }> };

// GET /api/images/:id — 名刺画像の配信（親カードの可視範囲でアクセス制御）
export const GET = handleApi(async (_req: NextRequest, ctx: RouteContext) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const image = await prisma.cardImage.findUnique({
    where: { id },
    include: { card: true },
  });
  if (!image || !canViewCard(user, image.card)) {
    return jsonError(404, "not_found", "画像が見つかりません");
  }

  const storage = getStorage();
  // S3等、署名付きURLに対応していればリダイレクト
  if (storage.getSignedUrl) {
    const url = await storage.getSignedUrl(image.storageKey, 300);
    return Response.redirect(url, 302);
  }

  const buffer = await storage.get(image.storageKey);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": image.mimeType,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
});
