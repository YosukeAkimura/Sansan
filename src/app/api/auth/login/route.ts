import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { verifyPassword } from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validation/auth";

export const POST = handleApi(async (req: NextRequest) => {
  const body = loginSchema.parse(await req.json());

  const user = await prisma.user.findUnique({
    where: { email: body.email },
    include: { tenant: true },
  });
  // ユーザー有無を区別しないエラーメッセージ（列挙攻撃対策）
  if (!user || !user.passwordHash || user.status !== "ACTIVE") {
    return jsonError(401, "invalid_credentials", "メールアドレスまたはパスワードが正しくありません");
  }
  const ok = await verifyPassword(body.password, user.passwordHash);
  if (!ok) {
    return jsonError(401, "invalid_credentials", "メールアドレスまたはパスワードが正しくありません");
  }

  await setSessionCookie(user.id);
  return NextResponse.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    tenant: { id: user.tenant.id, name: user.tenant.name },
  });
});
