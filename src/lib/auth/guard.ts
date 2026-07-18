import type { User, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSessionUserId } from "./session";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

/** セッションCookieから現在のユーザーを取得（未ログイン・無効ユーザーは null） */
export async function getCurrentUser(): Promise<User | null> {
  const uid = await getSessionUserId();
  if (!uid) return null;
  const user = await prisma.user.findUnique({ where: { id: uid } });
  if (!user || user.status !== "ACTIVE") return null;
  return user;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw new ApiError(401, "unauthorized", "ログインが必要です");
  }
  return user;
}

export function requireRole(user: User, roles: UserRole[]): void {
  if (!roles.includes(user.role)) {
    throw new ApiError(403, "forbidden", "この操作を行う権限がありません");
  }
}
