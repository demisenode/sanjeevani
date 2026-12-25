import { PrototypeBanner } from "@/components/prototype-banner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_NAME } from "@/lib/constants";

export default function FamilyBedsidePlaceholderPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9F8]">
      <PrototypeBanner />
      <main className="mx-auto flex w-full max-w-md flex-1 items-center p-4">
        <Card className="w-full">
          <CardHeader>
            <CardTitle>{APP_NAME} Bedside Guide</CardTitle>
            <CardDescription>
              No approved instructions published for this link yet.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-[#4A6467]">
              Please ask the ward nurse for your latest medicine schedule.
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
