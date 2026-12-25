"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HeartPulse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PrototypeBanner } from "@/components/prototype-banner";
import { APP_NAME } from "@/lib/constants";
import { isUserRole, resolvePostLoginRedirect } from "@/lib/auth";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    searchParams.get("error") === "no_role"
      ? "Account has no staff role assigned. Contact admin."
      : null,
  );
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      const { data: roleData, error: roleError } = await supabase.rpc("my_role");
      if (roleError || !isUserRole(roleData)) {
        await supabase.auth.signOut();
        setError("Account has no staff role assigned.");
        return;
      }

      const target = resolvePostLoginRedirect(roleData);
      router.replace(target);
      router.refresh();
    } catch {
      setError("Unable to sign in right now. Check connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="items-center text-center">
        <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F6E6E] text-white">
          <HeartPulse className="h-7 w-7" aria-hidden="true" />
        </div>
        <CardTitle className="text-2xl">{APP_NAME}</CardTitle>
        <CardDescription>Staff sign in for ward medication workflow</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="doctor@sanjeevani.demo"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-sm font-medium text-[#991B1B]"
            >
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

import { Suspense } from "react";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9F8]">
      <PrototypeBanner />
      <main className="flex flex-1 items-center justify-center p-4">
        <Suspense
          fallback={
            <Card className="w-full max-w-md p-6 text-center text-sm text-[#4A6467]">
              Loading sign in...
            </Card>
          }
        >
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
