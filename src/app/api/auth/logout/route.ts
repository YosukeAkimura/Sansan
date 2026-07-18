import { NextResponse } from "next/server";
import { handleApi } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth/session";

export const POST = handleApi(async () => {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
});
