"use client";

import { useRouter } from "next/navigation";

export default function LogoutButton() {
  const router = useRouter();
  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }
  return (
    <button
      onClick={onLogout}
      className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
    >
      ログアウト
    </button>
  );
}
