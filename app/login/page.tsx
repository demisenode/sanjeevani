import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";

export default function LoginPage() {
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-canvas lg:grid-cols-[1.05fr_1fr]">
      <aside className="flex flex-col justify-between bg-brand px-8 py-10 text-white sm:px-14 lg:px-16 lg:py-14">
        <div className="flex items-center gap-3">
          <SanjeevaniLogo variant="white" className="h-9 w-9" />
          <span className="font-display text-2xl font-bold tracking-[-0.02em] text-white">
            {APP_NAME}
          </span>
        </div>

        <div className="my-8 max-w-md space-y-5 lg:my-0">
          <p className="font-display text-5xl leading-[1.08] font-semibold tracking-[-0.02em] text-white sm:text-6xl">
            संजीवनी
          </p>
          <p className="text-xl leading-snug font-normal text-white/90 sm:text-2xl">
            Every family leaves knowing which medicine to give, and when.
          </p>
          <div className="h-px w-16 bg-white/30" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-white/80">
            Calm bedside order confirmation, safety-checked multilingual instructions, and direct
            nurse escalation.
          </p>
        </div>

        <p className="inline-flex w-fit items-center rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90">
          {PROTOTYPE_NOTICE}
        </p>
      </aside>

      <main className="flex items-center justify-center p-6 pt-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] sm:p-12">
        <Suspense
          fallback={<p className="text-sm text-muted-foreground">Loading sign in...</p>}
        >
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
