import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/db";
import LogoutButton from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

const ROLE_LABELS = { ADMIN: "管理者", MEMBER: "メンバー", VIEWER: "閲覧のみ" } as const;

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: user.tenantId },
    select: { name: true },
  });

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/cards" className="text-lg font-bold text-blue-700">
              Meishi Cloud
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <Link href="/cards" className="rounded-md px-3 py-1.5 hover:bg-slate-100">
                名刺一覧
              </Link>
              <Link href="/cards/upload" className="rounded-md px-3 py-1.5 hover:bg-slate-100">
                アップロード
              </Link>
              <Link href="/duplicates" className="rounded-md px-3 py-1.5 hover:bg-slate-100">
                重複候補
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-slate-500 sm:inline">
              {tenant.name} / {user.name}
              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                {ROLE_LABELS[user.role]}
              </span>
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
