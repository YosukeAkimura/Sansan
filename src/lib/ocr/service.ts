import { prisma } from "@/lib/db";
import { getOcrProvider } from "@/lib/ocr";
import { mapOcrResult } from "@/lib/ocr/mapper";
import { getStorage } from "@/lib/storage";
import { detectDuplicatesForCard } from "@/lib/duplicates/detector";
import type { Prisma } from "@prisma/client";

// 名刺1枚分のOCRパイプライン:
// OcrJob 作成 → 画像取得 → テキスト抽出 → 項目マッピング → カード更新 → 重複検出

const MAX_RAW_TEXT_LEN = 20_000;

export async function runOcrForCard(cardId: string): Promise<void> {
  const card = await prisma.businessCard.findUnique({
    where: { id: cardId },
    include: { images: { orderBy: { createdAt: "asc" }, take: 1 } },
  });
  if (!card || card.deletedAt) return;

  const provider = getOcrProvider();
  const job = await prisma.ocrJob.create({
    data: {
      tenantId: card.tenantId,
      cardId: card.id,
      provider: provider.name,
      status: "PROCESSING",
      startedAt: new Date(),
    },
  });

  try {
    const image = card.images[0];
    if (!image) throw new Error("名刺画像が登録されていません");

    const buffer = await getStorage().get(image.storageKey);
    const raw = await provider.extractText(buffer, image.mimeType);
    const mapped = mapOcrResult(raw);
    const rawText = raw.fullText.slice(0, MAX_RAW_TEXT_LEN);

    await prisma.$transaction([
      prisma.ocrJob.update({
        where: { id: job.id },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          rawResult: {
            fullText: rawText,
            providerPayload: (raw.providerPayload ?? null) as Prisma.InputJsonValue,
          },
          mappedResult: mapped as unknown as Prisma.InputJsonValue,
        },
      }),
      prisma.businessCard.update({
        where: { id: card.id },
        data: {
          ...mapped.fields,
          rawText,
          fieldConfidence: mapped.confidence,
          status: "NEEDS_REVIEW",
        },
      }),
    ]);

    await detectDuplicatesForCard(card.id);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[ocr] card=${cardId} 失敗:`, message);
    await prisma.$transaction([
      prisma.ocrJob.update({
        where: { id: job.id },
        data: { status: "FAILED", completedAt: new Date(), error: message },
      }),
      // OCR失敗でもユーザーが手入力で確認できるよう NEEDS_REVIEW に進める
      prisma.businessCard.update({
        where: { id: card.id },
        data: { status: "NEEDS_REVIEW" },
      }),
    ]);
  }
}

/** アップロード直後の非同期実行用（結果を待たない）。 */
export function runOcrForCardInBackground(cardId: string): void {
  void runOcrForCard(cardId).catch((err) => {
    console.error(`[ocr] バックグラウンド実行に失敗 card=${cardId}:`, err);
  });
}
