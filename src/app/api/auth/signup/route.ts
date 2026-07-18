import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi, jsonError } from "@/lib/api";
import { hashPassword } from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import { logActivity } from "@/lib/audit";
import { signupSchema } from "@/lib/validation/auth";

function slugify(name: string): string {
  const ascii = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // 日本語社名などASCII化できない場合はランダムslug
  return ascii.length >= 3 ? ascii.slice(0, 50) : `org-${crypto.randomBytes(4).toString("hex")}`;
}

export const POST = handleApi(async (req: NextRequest) => {
  const body = signupSchema.parse(await req.json());

  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) {
    return jsonError(409, "email_taken", "このメールアドレスは既に登録されています");
  }

  const passwordHash = await hashPassword(body.password);

  // slug 衝突時はリトライ
  let tenant = null;
  for (let attempt = 0; attempt < 3 && !tenant; attempt++) {
    const slug =
      attempt === 0
        ? slugify(body.tenantName)
        : `${slugify(body.tenantName)}-${crypto.randomBytes(2).toString("hex")}`;
    try {
      tenant = await prisma.tenant.create({
        data: {
          name: body.tenantName,
          slug,
          users: {
            create: {
              email: body.email,
              name: body.name,
              role: "ADMIN",
              passwordHash,
            },
          },
        },
        include: { users: true },
      });
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (code !== "P2002") throw err; // P2002 = unique制約違反 → slugを変えて再試行
    }
  }
  if (!tenant) {
    return jsonError(500, "tenant_create_failed", "組織の作成に失敗しました");
  }

  const admin = tenant.users[0];
  await logActivity({
    tenantId: tenant.id,
    userId: admin.id,
    action: "tenant.create",
    targetType: "Tenant",
    targetId: tenant.id,
  });

  await setSessionCookie(admin.id);
  return NextResponse.json(
    {
      user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug },
    },
    { status: 201 }
  );
});
