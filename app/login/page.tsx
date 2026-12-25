"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";
import { isUserRole, resolvePostLoginRedirect } from "@/lib/auth";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const DEMO_EMAILS = [
  { label: "Doctor", email: "doctor@sanjeevani.demo" },
  { label: "Pharmacy", email: "dispensary@sanjeevani.demo" },
  { label: "Nurse", email: "nurse@sanjeevani.demo" },
] as const;

const DEMO_PASSWORD = "SanjeevaniDemo!2026";

type LoginPhase = "idle" | "signing_in" | "checking_role" | "redirecting";

const PHASE_COPY: Record<Exclude<LoginPhase, "idle">, { button: string; hint: string; progress: string }> = {
  signing_in: {
    button: "Signing in...",
    hint: "Verifying credentials...",
    progress: "w-1/3",
  },
  checking_role: {
    button: "Checking role...",
    hint: "Confirming ward access...",
    progress: "w-2/3",
  },
  redirecting: {
    button: "Opening ward...",
    hint: "Loading your workspace...",
    progress: "w-11/12",
  },
};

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
  const [phase, setPhase] = useState<LoginPhase>("idle");
  const isBusy = phase !== "idle";
  const activeCopy = phase === "idle" ? null : PHASE_COPY[phase];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);
    setPhase("signing_in");

    let navigating = false;
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: signInData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      // Routing hint only; server pages verify fresh role from staff_profiles.
      const metaRole = signInData.user?.app_metadata?.role;
      let role: unknown = isUserRole(metaRole) ? metaRole : null;
      if (!role) {
        setPhase("checking_role");
        const { data: roleData, error: roleError } = await supabase.rpc("my_role");
        if (roleError || !isUserRole(roleData)) {
          await supabase.auth.signOut();
          setError("Account has no staff role assigned.");
          return;
        }
        role = roleData;
      }

      navigating = true;
      setPhase("redirecting");
      router.replace(resolvePostLoginRedirect(isUserRole(role) ? role : null));
    } catch {
      setError("Unable to sign in right now. Check connection and try again.");
    } finally {
      if (!navigating) {
        setPhase("idle");
      }
    }
  }

  return (
    <div className="w-full max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#102A2E] sm:text-3xl">
          Sign in to {APP_NAME}
        </h1>
        <p className="mt-1 text-sm text-[#4A6467]">
          Use your ward staff account to continue.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" aria-busy={isBusy}>
        <div className="space-y-2">
          <Label htmlFor="email" className="text-sm font-semibold text-[#102A2E]">
            Email
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={isBusy}
            className="h-13 rounded-xl border-[#CBD5E1] text-base focus-visible:ring-[#0B5CAD]"
            placeholder="doctor@sanjeevani.demo"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="password" className="text-sm font-semibold text-[#102A2E]">
            Password
          </Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            disabled={isBusy}
            className="h-13 rounded-xl border-[#CBD5E1] text-base focus-visible:ring-[#0B5CAD]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error ? (
          <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
            <AlertDescription className="font-medium text-[#991B1B]">{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-2.5">
          <Button
            type="submit"
            size="lg"
            className="h-14 w-full rounded-xl text-base font-semibold disabled:opacity-90"
            disabled={isBusy}
          >
            {activeCopy ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                {activeCopy.button}
              </>
            ) : (
              "Sign in"
            )}
          </Button>

          {activeCopy ? (
            <div role="status" aria-live="polite" className="space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE5E4]">
                <div
                  className={`h-full rounded-full bg-[#0B5CAD] transition-all duration-300 ease-out animate-pulse ${activeCopy.progress}`}
                />
              </div>
              <p className="text-center text-xs font-medium text-[#0F3D6E]">
                {activeCopy.hint}
              </p>
            </div>
          ) : null}
        </div>
      </form>

      <div className="space-y-3 pt-2">
        <Separator className="bg-[#DCE5E4]" />
        <p className="text-sm font-semibold text-[#102A2E]">
          Trying the demo? Tap a role to fill email &amp; password
        </p>
        <div className="grid grid-cols-3 gap-2.5">
          {DEMO_EMAILS.map((role) => (
            <Button
              key={role.label}
              type="button"
              variant="outline"
              disabled={isBusy}
              className="h-12 rounded-xl font-semibold"
              onClick={() => {
                setEmail(role.email);
                setPassword(DEMO_PASSWORD);
              }}
            >
              {role.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-[#475569]">
          Demo password:{" "}
          <code className="rounded bg-[#EEF2F6] px-1.5 py-0.5 font-semibold text-[#0F172A]">
            {DEMO_PASSWORD}
          </code>{" "}
          (invented prototype accounts only)
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-[100dvh] grid-cols-1 bg-white lg:grid-cols-2">
      <aside className="flex flex-col justify-center border-b-4 border-[#F59E0B] bg-[#0F3D6E] px-8 py-12 text-white sm:px-14 lg:border-r-4 lg:border-b-0 lg:px-16">
        <div className="max-w-md space-y-5">
          <div className="flex items-center gap-4">
            <SanjeevaniLogo variant="white" className="h-12 w-12" />
            <span className="text-5xl font-bold tracking-tight">संजीवनी</span>
          </div>
          <p className="text-sm font-medium text-white/80">
            {APP_NAME} — Ward medication safety
          </p>
          <p className="text-2xl leading-snug font-normal sm:text-3xl">
            Every family goes home knowing which medicine to give, and when.
          </p>
          <p className="border-t border-white/25 pt-4 text-sm text-white/85">
            {PROTOTYPE_NOTICE}
          </p>
        </div>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-12">
        <Suspense
          fallback={<p className="text-sm text-[#4A6467]">Loading sign in...</p>}
        >
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
