"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    let navigating = false;
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) {
        toast.error(error.message || "Could not sign out. Try again.");
        return;
      }
      navigating = true;
      window.location.replace("/login");
    } catch {
      toast.error("Network error while signing out. Try again.");
    } finally {
      if (!navigating) {
        setLoading(false);
      }
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleSignOut}
      disabled={loading}
      className="min-h-[40px] border-border bg-surface px-3.5 text-xs font-semibold text-ink"
    >
      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="hidden sm:inline">{loading ? "Signing out..." : "Sign out"}</span>
      <span className="sr-only sm:hidden">{loading ? "Signing out" : "Sign out"}</span>
    </Button>
  );
}
