import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

type Db = Prisma.TransactionClient | typeof prisma;

export interface AuditEntry {
  tenantId: string;
  userId: string | null;
  action: string; // 例: "card.create", "card.merge"
  targetType: string; // 例: "BusinessCard"
  targetId: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

/** 監査ログの記録。トランザクション内では tx を渡す。 */
export async function logActivity(entry: AuditEntry, db: Db = prisma): Promise<void> {
  await db.activityLog.create({
    data: {
      tenantId: entry.tenantId,
      userId: entry.userId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      metadata: entry.metadata,
      ipAddress: entry.ipAddress ?? null,
    },
  });
}
