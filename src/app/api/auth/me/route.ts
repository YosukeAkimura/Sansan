import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApi } from "@/lib/api";
import { requireUser } from "@/lib/auth/guard";

export const GET = handleApi(async () => {
  const user = await requireUser();
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: user.tenantId },
    select: { id: true, name: true, slug: true },
  });
  return NextResponse.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    tenant,
  });
});
