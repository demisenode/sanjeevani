import { redirect } from "next/navigation";
import { resolvePostLoginRedirect } from "@/lib/auth";
import { getStaffSession } from "@/lib/supabase/server";

export default async function HomePage() {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  redirect(resolvePostLoginRedirect(session.role));
}
