import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  redirect(user ? "/cards" : "/login");
}
