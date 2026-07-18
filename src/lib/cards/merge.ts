import type { BusinessCard, Prisma, User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { ApiError } from "@/lib/auth/guard";
import { canEditCard } from "@/lib/tenant";
import { CARD_FIELD_KEYS, type CardFieldKey } from "@/lib/ocr/types";

// 名刺マージ:
// - target に source の情報を統合（target の値を優先、欠けは source で補完、overrides は最優先）
// - 画像・タグ・接点履歴・OCRジョブを target へ移管
// - source は論理削除し mergedIntoId で追跡
// - 関連する重複候補を解決済みにする

const MERGEABLE_TEXT_FIELDS: readonly CardFieldKey[] = CARD_FIELD_KEYS;

export async function mergeCards(params: {
  user: User;
  sourceCardId: string;
  targetCardId: string;
  fieldOverrides?: Record<string, string | null>;
}): Promise<BusinessCard> {
  const { user, sourceCardId, targetCardId, fieldOverrides } = params;

  if (sourceCardId === targetCardId) {
    throw new ApiError(400, "invalid_merge", "同じ名刺同士はマージできません");
  }

  const [source, target] = await Promise.all([
    prisma.businessCard.findUnique({ where: { id: sourceCardId } }),
    prisma.businessCard.findUnique({ where: { id: targetCardId } }),
  ]);
  if (!source || !target) {
    throw new ApiError(404, "not_found", "名刺が見つかりません");
  }
  if (!canEditCard(user, source) || !canEditCard(user, target)) {
    throw new ApiError(403, "forbidden", "両方の名刺の編集権限が必要です");
  }

  // フィールド統合: overrides > target の既存値 > source の値
  const data: Prisma.BusinessCardUpdateInput = {};
  for (const key of MERGEABLE_TEXT_FIELDS) {
    const override = fieldOverrides?.[key];
    if (override !== undefined) {
      data[key] = override;
    } else if (target[key] == null && source[key] != null) {
      data[key] = source[key];
    }
  }
  if (target.memo == null && source.memo != null) data.memo = source.memo;
  if (target.exchangedAt == null && source.exchangedAt != null) {
    data.exchangedAt = source.exchangedAt;
  }
  if (target.exchangedContext == null && source.exchangedContext != null) {
    data.exchangedContext = source.exchangedContext;
  }

  // 信頼度マップも統合（採用した source 由来の項目のみ引き継ぐ）
  const targetConf = (target.fieldConfidence ?? {}) as Record<string, number>;
  const sourceConf = (source.fieldConfidence ?? {}) as Record<string, number>;
  const mergedConf: Record<string, number> = { ...targetConf };
  for (const key of MERGEABLE_TEXT_FIELDS) {
    if (data[key] !== undefined && sourceConf[key] !== undefined && targetConf[key] === undefined) {
      mergedConf[key] = sourceConf[key];
    }
  }

  const now = new Date();
  const updatedTarget = await prisma.$transaction(async (tx) => {
    // 関連レコードの移管
    await tx.cardImage.updateMany({
      where: { cardId: source.id },
      data: { cardId: target.id },
    });
    await tx.ocrJob.updateMany({
      where: { cardId: source.id },
      data: { cardId: target.id },
    });
    await tx.contactEvent.updateMany({
      where: { cardId: source.id },
      data: { cardId: target.id },
    });

    // タグ: target に既に付いているタグは移さず削除（複合PK衝突を回避）
    const targetTags = await tx.cardTag.findMany({
      where: { cardId: target.id },
      select: { tagId: true },
    });
    if (targetTags.length > 0) {
      await tx.cardTag.deleteMany({
        where: { cardId: source.id, tagId: { in: targetTags.map((t) => t.tagId) } },
      });
    }
    await tx.cardTag.updateMany({
      where: { cardId: source.id },
      data: { cardId: target.id },
    });

    // source を論理削除
    await tx.businessCard.update({
      where: { id: source.id },
      data: { deletedAt: now, mergedIntoId: target.id, status: "CONFIRMED" },
    });

    // このペアの重複候補を解決済みに
    await tx.duplicateCandidate.updateMany({
      where: {
        OR: [
          { cardAId: source.id, cardBId: target.id },
          { cardAId: target.id, cardBId: source.id },
        ],
      },
      data: { status: "MERGED", resolvedById: user.id, resolvedAt: now },
    });

    return tx.businessCard.update({
      where: { id: target.id },
      data: { ...data, fieldConfidence: mergedConf },
    });
  });

  await logActivity({
    tenantId: user.tenantId,
    userId: user.id,
    action: "card.merge",
    targetType: "BusinessCard",
    targetId: target.id,
    metadata: { sourceCardId: source.id },
  });

  return updatedTarget;
}
