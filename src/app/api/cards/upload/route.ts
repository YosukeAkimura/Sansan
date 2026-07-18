import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { requireUser, requireRole } from "@/lib/auth/guard";
import { getStorage } from "@/lib/storage";
import { logActivity } from "@/lib/audit";
import { runOcrForCardInBackground } from "@/lib/ocr/service";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_FILES_PER_UPLOAD,
  MAX_IMAGE_BYTES,
  uploadVisibilitySchema,
} from "@/lib/validation/card";

// POST /api/cards/upload — 名刺画像のアップロード（multipart, 複数枚可）
// 1画像 = 1名刺としてカードを作成し、OCRジョブを非同期起動して 202 を返す。
export const POST = handleApi(async (req: NextRequest) => {
  const user = await requireUser();
  requireRole(user, ["ADMIN", "MEMBER"]);

  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const visibility = uploadVisibilitySchema.parse(form.get("visibility") ?? undefined);

  if (files.length === 0) {
    return jsonError(400, "no_files", "画像ファイルを1枚以上指定してください");
  }
  if (files.length > MAX_FILES_PER_UPLOAD) {
    return jsonError(400, "too_many_files", `一度にアップロードできるのは${MAX_FILES_PER_UPLOAD}枚までです`);
  }
  for (const file of files) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return jsonError(400, "unsupported_type", `対応していない画像形式です: ${file.name}（${file.type || "不明"}）`);
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return jsonError(400, "file_too_large", `ファイルサイズは10MB以下にしてください: ${file.name}`);
    }
    if (file.size === 0) {
      return jsonError(400, "empty_file", `空のファイルです: ${file.name}`);
    }
  }

  const storage = getStorage();
  const created: Array<{ id: string; imageId: string; fileName: string }> = [];

  for (const file of files) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";

    const card = await prisma.businessCard.create({
      data: {
        tenantId: user.tenantId,
        ownerId: user.id,
        visibility,
        status: "PROCESSING",
      },
    });

    const storageKey = `${user.tenantId}/cards/${card.id}/${crypto.randomUUID()}.${ext}`;
    await storage.put(storageKey, buffer, file.type);

    const image = await prisma.cardImage.create({
      data: {
        cardId: card.id,
        tenantId: user.tenantId,
        side: "FRONT",
        storageKey,
        mimeType: file.type,
        sizeBytes: file.size,
      },
    });

    await logActivity({
      tenantId: user.tenantId,
      userId: user.id,
      action: "card.create",
      targetType: "BusinessCard",
      targetId: card.id,
      metadata: { fileName: file.name },
    });

    created.push({ id: card.id, imageId: image.id, fileName: file.name });
  }

  // OCRは非同期で実行（結果は GET /api/cards/:id/ocr でポーリング）
  for (const c of created) {
    runOcrForCardInBackground(c.id);
  }

  return NextResponse.json({ cards: created }, { status: 202 });
});
