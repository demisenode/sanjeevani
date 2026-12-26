"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { APP_NAME } from "@/lib/constants";
import { isUserRole, resolvePostLoginRedirect } from "@/lib/auth";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const DEMO_EMAILS = [
  { label: "Doctor", email: "doctor@sanjeevani.demo" },
  { label: "Nurse", email: "nurse@sanjeevani.demo" },
  { label: "Pharmacy", email: "dispensary@sanjeevani.demo" },
  { label: "Reception", email: "receptionist@sanjeevani.demo" },
] as const;

const DEMO_PASSWORD = "SanjeevaniDemo!2026";

type LoginPhase = "idle" | "signing_in" | "checking_role" | "redirecting";

const PHASE_COPY: Record<
  Exclude<LoginPhase, "idle">,
  { button: string; hint: string; progress: string }
> = {
  signing_in: {
    button: "Signing in...",
    hint: "Verifying credentials...",
    progress: "scale-x-[0.33]",
  },
  checking_role: {
    button: "Checking role...",
    hint: "Confirming ward access...",
    progress: "scale-x-[0.66]",
  },
  redirecting: {
    button: "Opening ward...",
    hint: "Loading your workspace...",
    progress: "scale-x-[0.92]",
  },
};

export function LoginForm() {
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
      setError("Unable to sign in right now. Check your connection and try again.");
    } finally {
      if (!navigating) {
        setPhase("idle");
      }
    }
  }

  return (
    <div className="paper-card w-full max-w-md space-y-6 p-6 sm:p-8">
      <div>
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.02em] text-ink">
          Sign in to {APP_NAME}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Use your ward staff account to continue.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" aria-busy={isBusy}>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            required
            disabled={isBusy}
            className="min-h-[52px]"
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
            enterKeyHint="go"
            required
            disabled={isBusy}
            className="min-h-[52px]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription className="font-medium">{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-2.5 pt-1">
          <Button type="submit" size="lg" className="w-full" disabled={isBusy}>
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
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-primary-soft">
                <div
                  className={`h-full w-full origin-left rounded-full bg-primary transition-transform duration-300 ease-[var(--ease-out)] ${activeCopy.progress}`}
                />
              </div>
              <p className="text-center text-xs font-semibold text-brand">
                {activeCopy.hint}
              </p>
            </div>
          ) : null}
        </div>
      </form>

      <div className="space-y-3 pt-1">
        <Separator className="bg-border-soft" />
        <p className="text-sm font-semibold text-ink">
          Trying the demo? Tap a role to fill credentials
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DEMO_EMAILS.map((role) => (
            <Button
              key={role.label}
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              className="min-h-12 font-semibold"
              onClick={() => {
                setEmail(role.email);
                setPassword(DEMO_PASSWORD);
              }}
            >
              {role.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Demo password:{" "}
          <code className="rounded-md bg-primary-soft px-1.5 py-0.5 font-mono font-semibold text-brand">
            {DEMO_PASSWORD}
          </code>{" "}
          (invented accounts only)
        </p>
      </div>
    </div>
  );
}
