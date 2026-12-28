"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertDialog } from "radix-ui";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { AudioLines, CheckCircle2, Copy, ExternalLink, Loader2, Mail, MessageCircle, QrCode, ShieldOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTimeIST } from "@/lib/orders";

interface QrBedsidePanelProps {
  admissionId: string;
  bedNumber: string;
  /** Expiry ISO of an existing active (non-revoked, non-expired) link loaded from server. */
  initialExpiresAt?: string | null;
  lockedReason?: string | null;
}

export function QrBedsidePanel({
  admissionId,
  bedNumber,
  initialExpiresAt = null,
  lockedReason = null,
}: QrBedsidePanelProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [rotateDialogOpen, setRotateDialogOpen] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(initialExpiresAt);
  const [copied, setCopied] = useState(false);
  const [copiedCheckIn, setCopiedCheckIn] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailing, setEmailing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasActiveLink = Boolean(url || expiresAt);

  async function generateLink() {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const response = await fetch("/api/bedside-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admissionId }),
      });
      const payload = (await response.json()) as {
        url?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!response.ok || !payload.url) {
        const msg = payload.error ?? "Could not generate QR link.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setUrl(payload.url);
      setExpiresAt(payload.expiresAt ?? null);
      setRotateDialogOpen(false);
      setCopied(false);
      toast.success(`QR link ready for Bed ${bedNumber}.`);
      router.refresh();
    } catch {
      const msg = "Network error while creating QR link.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function revokeLinks() {
    setError(null);
    setMessage(null);
    setRevoking(true);
    try {
      const response = await fetch("/api/bedside-links/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admissionId }),
      });
      if (!response.ok) {
        const msg = "Could not revoke links.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setUrl(null);
      setExpiresAt(null);
      setRevokeDialogOpen(false);
      const msg = `All active QR links for Bed ${bedNumber} have been revoked.`;
      setMessage(msg);
      toast.success(msg);
      router.refresh();
    } catch {
      const msg = "Network error while revoking links.";
      setError(msg);
      toast.error(msg);
    } finally {
      setRevoking(false);
    }
  }

  const checkInUrl = (() => {
    if (!url) return null;
    try {
      const parsed = new URL(url);
      parsed.searchParams.set("call", "1");
      return parsed.toString();
    } catch {
      return null;
    }
  })();

  const whatsappCheckInUrl = checkInUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `Sanjeevani bedside check-in for Bed ${bedNumber}. Tap to hear approved care instructions or ask a question: ${checkInUrl}`,
      )}`
    : null;

  async function copyCheckInUrl() {
    if (!checkInUrl) return;
    try {
      await navigator.clipboard.writeText(checkInUrl);
      setCopiedCheckIn(true);
      toast.success("Voice check-in link (?call=1) copied.");
      setTimeout(() => setCopiedCheckIn(false), 1800);
    } catch {
      toast.error("Could not copy check-in link.");
    }
  }

  async function copyUrl() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Bedside link copied to clipboard.");
    } catch {
      setCopied(false);
      toast.error("Could not copy link. Copy it manually from the box.");
    }
  }

  async function sendEmailLink() {
    if (!url) return;
    const trimmed = emailTo.trim();
    if (!trimmed) {
      toast.error("Enter a family email address first.");
      return;
    }
    setError(null);
    setMessage(null);
    setEmailing(true);
    try {
      const response = await fetch("/api/bedside-links/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admissionId,
          email: trimmed,
          bedsideUrl: url,
          expiresAt,
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not send bedside link email.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setEmailTo("");
      const msg = `Care guide link emailed to ${trimmed} (no diagnosis, full name, or UHID included).`;
      setMessage(msg);
      toast.success(msg);
    } catch {
      const msg = "Network error while sending email.";
      setError(msg);
      toast.error(msg);
    } finally {
      setEmailing(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>3. Bedside QR · बेड {bedNumber}</CardTitle>
              {hasActiveLink && expiresAt ? (
                <Badge variant="given" className="font-mono tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Active · expires {formatDateTimeIST(expiresAt)} IST
                </Badge>
              ) : null}
            </div>
            <CardDescription className="mt-1">
              No login, zero diagnosis, zero full name, zero UHID. Auto-expires at the end of the
              longest active course plus 1 day.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2">
            {hasActiveLink ? (
              <AlertDialog.Root open={rotateDialogOpen} onOpenChange={setRotateDialogOpen}>
                <AlertDialog.Trigger asChild>
                  <Button type="button" disabled={loading || Boolean(lockedReason)}>
                    {loading ? (
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <QrCode className="h-5 w-5" aria-hidden="true" />
                    )}
                    Rotate QR link
                  </Button>
                </AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/45" />
                  <AlertDialog.Content className="dialog-motion prana-shadow-dialog fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-border bg-surface p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    <AlertDialog.Title className="font-display text-xl font-semibold text-ink">
                      Rotate QR link for Bed {bedNumber}?
                    </AlertDialog.Title>
                    <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                      Generating a new QR code immediately invalidates any previously printed or
                      shared family link for Bed {bedNumber}.
                    </AlertDialog.Description>
                    <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                      <AlertDialog.Cancel asChild>
                        <Button type="button" variant="outline" disabled={loading}>
                          Cancel
                        </Button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <Button
                          type="button"
                          disabled={loading}
                          onClick={(e) => {
                            e.preventDefault();
                            void generateLink();
                          }}
                        >
                          {loading ? "Rotating..." : "Rotate & create new QR"}
                        </Button>
                      </AlertDialog.Action>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            ) : (
              <Button
                type="button"
                disabled={loading || Boolean(lockedReason)}
                onClick={() => void generateLink()}
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <QrCode className="h-5 w-5" aria-hidden="true" />
                )}
                Generate QR link
              </Button>
            )}

            <AlertDialog.Root open={revokeDialogOpen} onOpenChange={setRevokeDialogOpen}>
              <AlertDialog.Trigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  disabled={revoking || !hasActiveLink}
                  className="border-danger-border bg-surface text-danger-ink hover:bg-danger-bg"
                >
                  <ShieldOff className="h-4 w-4" aria-hidden="true" />
                  Revoke links
                </Button>
              </AlertDialog.Trigger>
              <AlertDialog.Portal>
                <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/45" />
                <AlertDialog.Content className="dialog-motion prana-shadow-dialog fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-border bg-surface p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <AlertDialog.Title className="font-display text-xl font-semibold text-ink">
                    Revoke active QR links for Bed {bedNumber}?
                  </AlertDialog.Title>
                  <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                    Every printed or shared family QR link for Bed {bedNumber} will stop working
                    immediately. You can generate a new link afterward.
                  </AlertDialog.Description>
                  <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                    <AlertDialog.Cancel asChild>
                      <Button type="button" variant="outline" disabled={revoking}>
                        Cancel
                      </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={revoking}
                        onClick={(e) => {
                          e.preventDefault();
                          void revokeLinks();
                        }}
                      >
                        {revoking ? "Revoking..." : "Revoke links"}
                      </Button>
                    </AlertDialog.Action>
                  </div>
                </AlertDialog.Content>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {lockedReason ? (
          <Alert className="border-warn-border bg-warn-bg text-warn-ink">
            <AlertDescription className="font-medium text-warn-ink">
              {lockedReason}
            </AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {message ? (
          <Alert className="border-border bg-primary-soft text-ink">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}

        {!url && expiresAt ? (
          <div className="enter-rise rounded-[16px] border border-brand/20 bg-primary-soft px-4 py-3.5 text-sm text-ink">
            <p className="font-semibold text-brand">
              An active QR link already exists for Bed {bedNumber} (expires{" "}
              <span className="font-mono tabular-nums">{formatDateTimeIST(expiresAt)} IST</span>).
            </p>
            <p className="mt-1 text-muted-foreground">
              For security, only a SHA-256 hash is stored on the server, so the raw QR URL is shown
              only once when created. Rotate only if you need to print a replacement QR.
            </p>
          </div>
        ) : null}

        {url ? (
          <div className="enter-rise flex flex-wrap items-center gap-5 rounded-[18px] border border-border-soft bg-canvas p-4">
            <div className="rounded-[14px] border border-border bg-white p-3 text-ink">
              <QRCodeSVG value={url} size={132} fgColor="currentColor" />
            </div>
            <div className="min-w-[220px] flex-1 space-y-2">
              <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                Ready for Bed {bedNumber} family phone
              </p>
              <p className="break-all rounded-[12px] border border-border bg-surface px-3 py-2 font-mono text-xs text-muted-foreground">
                {url}
              </p>
              {expiresAt ? (
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  Expires {formatDateTimeIST(expiresAt)} IST · Shown once (print or copy now)
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyUrl()}
                  className="min-h-11 min-w-[118px] bg-surface"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {copied ? "Copied!" : "Copy link"}
                </Button>
                <Button asChild variant="outline" size="sm" className="min-h-11 bg-surface">
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    Open preview
                  </a>
                </Button>
              </div>
              {checkInUrl ? (
                <div className="space-y-1.5 rounded-[12px] border border-primary/25 bg-primary-soft/60 p-3">
                  <p className="text-xs font-semibold text-ink">
                    Active-stay voice check-in (omits name, diagnosis, UHID)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copyCheckInUrl()}
                      className="min-h-10 bg-surface"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {copiedCheckIn ? "Copied!" : "Copy check-in"}
                    </Button>
                    {whatsappCheckInUrl ? (
                      <Button asChild variant="outline" size="sm" className="min-h-10 bg-surface">
                        <a href={whatsappCheckInUrl} target="_blank" rel="noreferrer">
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          WhatsApp check-in
                        </a>
                      </Button>
                    ) : null}
                    <Button asChild size="sm" className="min-h-10">
                      <a href={checkInUrl} target="_blank" rel="noreferrer">
                        <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
                        Open voice check-in
                      </a>
                    </Button>
                  </div>
                </div>
              ) : null}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendEmailLink();
                }}
                className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-center"
              >
                <Input
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="Family email (omits name/diagnosis/UHID)"
                  aria-label="Family email address"
                  className="min-h-11 bg-surface"
                  autoComplete="email"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  disabled={emailing || !emailTo.trim()}
                  className="min-h-11 shrink-0 bg-surface"
                >
                  {emailing ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  )}
                  {emailing ? "Sending..." : "Email link"}
                </Button>
              </form>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
