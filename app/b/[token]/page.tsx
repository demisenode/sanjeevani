import { FamilyBedsideView } from "@/components/family-bedside-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveActiveBedsideLink } from "@/lib/bedside";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";
import { loadFamilyGuides } from "@/lib/family-guides";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function FamilyBedsidePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ call?: string }>;
}) {
  const { token } = await params;
  const resolvedSearchParams = await searchParams;
  const initialCallOpen = resolvedSearchParams.call === "1";
  const admin = createSupabaseAdminClient();
  const linkResult = await resolveActiveBedsideLink(admin, token);

  if (!linkResult.ok) {
    const isInvalid = linkResult.status === 404;
    return (
      <div className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top,0px)]">
        <main className="mx-auto flex w-full max-w-md flex-1 items-center p-4">
          <Card className="w-full">
            <CardHeader>
              <p
                role="note"
                className="text-xs font-semibold text-accent-warm"
              >
                {PROTOTYPE_NOTICE}
              </p>
              <CardTitle>{APP_NAME} bedside guide</CardTitle>
              <CardDescription>
                {isInvalid
                  ? "This bedside link is not valid."
                  : "This link has expired or been revoked."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-base text-muted-foreground">
                {isInvalid
                  ? "Please scan the latest QR code at the bedside or ask the ward nurse."
                  : "Please ask the ward nurse for an updated QR code."}
              </p>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const guides = await loadFamilyGuides(linkResult.admission.id);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top,0px)]">
      <FamilyBedsideView
        token={token}
        bedNumber={linkResult.admission.bed_label || "—"}
        guides={guides}
        initialCallOpen={initialCallOpen}
      />
    </div>
  );
}
