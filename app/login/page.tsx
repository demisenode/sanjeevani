import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";

export default function LoginPage() {
  return (
    <div className="grid min-h-[100dvh] grid-cols-1 bg-white lg:grid-cols-2">
      <aside className="flex flex-col justify-center border-b-4 border-accent-warm bg-brand px-8 py-12 text-white sm:px-14 lg:border-r-4 lg:border-b-0 lg:px-16">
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
          fallback={<p className="text-sm text-muted-foreground">Loading sign in...</p>}
        >
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
