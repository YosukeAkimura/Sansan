import { prisma } from "@/lib/db";
import { normalizeCompanyName } from "@/lib/company-normalizer";
import { diceSimilarity } from "@/lib/similarity";

// 重複名刺の検出。
// - メール完全一致は確定的にスコア 1.0
// - それ以外は 氏名類似(0.55) + 会社名類似(0.30) + 電話一致(0.15) の加重和
// しきい値以上のペアを DuplicateCandidate として登録する。

export const DUPLICATE_THRESHOLD = 0.7;

export interface DuplicateScoreInput {
  fullName: string | null;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
}

export interface DuplicateScore {
  score: number;
  reason: Record<string, string | number>;
}

function normalizeEmail(email: string | null): string | null {
  const e = email?.trim().toLowerCase();
  return e ? e : null;
}

function phoneDigits(phone: string | null): string | null {
  const d = phone?.normalize("NFKC").replace(/\D/g, "");
  return d && d.length >= 9 ? d : null;
}

export function scoreCardPair(
  a: DuplicateScoreInput,
  b: DuplicateScoreInput
): DuplicateScore {
  const emailA = normalizeEmail(a.email);
  const emailB = normalizeEmail(b.email);
  if (emailA && emailB && emailA === emailB) {
    return { score: 1, reason: { email: "exact" } };
  }

  const nameSim = diceSimilarity(a.fullName, b.fullName);
  const companySim = diceSimilarity(
    normalizeCompanyName(a.companyName),
    normalizeCompanyName(b.companyName)
  );

  const phonesA = [phoneDigits(a.phone), phoneDigits(a.mobile)].filter(Boolean);
  const phonesB = [phoneDigits(b.phone), phoneDigits(b.mobile)].filter(Boolean);
  const phoneExact = phonesA.some((p) => phonesB.includes(p));

  const score = 0.55 * nameSim + 0.3 * companySim + (phoneExact ? 0.15 : 0);
  return {
    score: Math.round(score * 100) / 100,
    reason: {
      fullName: Math.round(nameSim * 100) / 100,
      companyName: Math.round(companySim * 100) / 100,
      phone: phoneExact ? "exact" : "none",
    },
  };
}

/**
 * 指定カードについて同一テナント内の重複候補を検出し、DuplicateCandidate を upsert する。
 * 既存候補（DISMISSED / MERGED 含む）のステータスは変更せず、スコアのみ更新する。
 *
 * MVP: 直近500件との総当たり比較。件数が増えたら pg_trgm による
 * DB側プレフィルタに切り替える（reason/score のロジックはそのまま流用可能）。
 */
export async function detectDuplicatesForCard(cardId: string): Promise<number> {
  const card = await prisma.businessCard.findUnique({
    where: { id: cardId },
    select: {
      id: true,
      tenantId: true,
      deletedAt: true,
      fullName: true,
      companyName: true,
      email: true,
      phone: true,
      mobile: true,
    },
  });
  if (!card || card.deletedAt) return 0;
  if (!card.fullName && !card.email) return 0;

  const candidates = await prisma.businessCard.findMany({
    where: {
      tenantId: card.tenantId,
      deletedAt: null,
      id: { not: card.id },
      OR: [
        ...(card.email ? [{ email: { equals: card.email, mode: "insensitive" as const } }] : []),
        { fullName: { not: null } },
      ],
    },
    select: {
      id: true,
      fullName: true,
      companyName: true,
      email: true,
      phone: true,
      mobile: true,
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  let found = 0;
  for (const other of candidates) {
    const { score, reason } = scoreCardPair(card, other);
    if (score < DUPLICATE_THRESHOLD) continue;

    // ペアの一意性のため ID順に並べる
    const [cardAId, cardBId] = [card.id, other.id].sort();
    await prisma.duplicateCandidate.upsert({
      where: { cardAId_cardBId: { cardAId, cardBId } },
      create: {
        tenantId: card.tenantId,
        cardAId,
        cardBId,
        score,
        reason,
      },
      // ステータスは触らない（DISMISSED の復活を防ぐ）
      update: { score, reason },
    });
    found++;
  }
  return found;
}
