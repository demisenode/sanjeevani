"use client";

import { useState } from "react";
import { AlertDialog } from "radix-ui";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Copy, ExternalLink, Loader2, QrCode, ShieldOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTimeIST } from "@/lib/orders";

interface QrBedsidePanelProps {
  patientId: string;
  bedNumber: string;
}

export function QrBedsidePanel({ patientId, bedNumber }: QrBedsidePanelProps) {
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generateLink() {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const response = await fetch("/api/bedside-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId }),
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
      setCopied(false);
      toast.success(`QR link ready for Bed ${bedNumber}.`);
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
        body: JSON.stringify({ patientId }),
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
    } catch {
      const msg = "Network error while revoking links.";
      setError(msg);
      toast.error(msg);
    } finally {
      setRevoking(false);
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

  return (
    <Card className="border-border">
      <CardHeader>
        <CardTitle className="text-lg">Family QR link — Bed {bedNumber}</CardTitle>
        <CardDescription>
          No login required for families. Shows only approved, non-stale instructions — never
          diagnosis, full name, or UHID.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            disabled={loading}
            onClick={() => void generateLink()}
            className="h-[52px] gap-2 px-5"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <QrCode className="h-5 w-5" aria-hidden="true" />
            )}
            {url ? "Rotate QR link" : "Generate QR link"}
          </Button>

          <AlertDialog.Root open={revokeDialogOpen} onOpenChange={setRevokeDialogOpen}>
            <AlertDialog.Trigger asChild>
              <Button
                type="button"
                variant="outline"
                disabled={revoking}
                className="h-[52px] gap-2 border-danger-border px-5 text-sm font-semibold text-danger-ink hover:bg-danger-bg"
              >
                <ShieldOff className="h-4 w-4" aria-hidden="true" />
                Revoke links
              </Button>
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/50" />
              <AlertDialog.Content className="dialog-motion fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-white p-6 shadow-xl focus:outline-none">
                <AlertDialog.Title className="text-lg font-bold text-ink">
                  Revoke active QR links for Bed {bedNumber}?
                </AlertDialog.Title>
                <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                  Every printed or shared family QR link for Bed {bedNumber} will stop working
                  immediately. You can generate a new link afterward.
                </AlertDialog.Description>
                <div className="mt-6 flex flex-wrap justify-end gap-3">
                  <AlertDialog.Cancel asChild>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={revoking}
                      className="min-h-12 border-border text-ink hover:bg-primary-soft"
                    >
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
                      className="min-h-12"
                    >
                      {revoking ? "Revoking..." : "Revoke links"}
                    </Button>
                  </AlertDialog.Action>
                </div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        </div>

        {error ? (
          <Alert className="border-danger-border bg-danger-bg text-danger-ink">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {message ? (
          <Alert className="border-border bg-primary-soft text-ink">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}

        {url ? (
          <div className="enter-rise flex flex-wrap items-center gap-6 rounded-[14px] border border-border bg-primary-soft p-4">
            <div className="rounded-[14px] bg-white p-3 shadow-sm">
              <QRCodeSVG value={url} size={148} />
            </div>
            <div className="min-w-[220px] flex-1 space-y-2">
              <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                Ready for Bed {bedNumber} family phone
              </p>
              <p className="break-all rounded-lg border border-border bg-white px-3 py-2 text-xs text-muted-foreground">
                {url}
              </p>
              {expiresAt ? (
                <p className="text-xs text-muted-foreground">
                  Expires {formatDateTimeIST(expiresAt)} IST
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copyUrl()}
                  className="min-h-12 min-w-[118px] justify-center gap-1.5 border-border bg-white text-sm text-ink"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {copied ? "Copied!" : "Copy link"}
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="min-h-12 gap-1.5 border-border bg-white text-sm text-ink"
                >
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    Open preview
                  </a>
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
