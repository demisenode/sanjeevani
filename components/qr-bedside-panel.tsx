"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, ExternalLink, Loader2, QrCode, ShieldOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface QrBedsidePanelProps {
  patientId: string;
  bedNumber: string;
}

export function QrBedsidePanel({ patientId, bedNumber }: QrBedsidePanelProps) {
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);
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
        setError(payload.error ?? "Could not generate QR link.");
        return;
      }
      setUrl(payload.url);
      setExpiresAt(payload.expiresAt ?? null);
      setCopied(false);
    } catch {
      setError("Network error while creating QR link.");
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
        setError("Could not revoke links.");
        return;
      }
      setUrl(null);
      setExpiresAt(null);
      setMessage(`All active QR links for Bed ${bedNumber} have been revoked.`);
    } catch {
      setError("Network error while revoking links.");
    } finally {
      setRevoking(false);
    }
  }

  async function copyUrl() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Card className="border-[#CBD5E1]">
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
            className="h-[52px] gap-2 rounded-[10px] bg-[#0B5CAD] px-5 text-base font-semibold text-white hover:bg-[#094A8C]"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <QrCode className="h-5 w-5" aria-hidden="true" />
            )}
            {url ? "Rotate QR link" : "Generate QR link"}
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={revoking}
            onClick={() => void revokeLinks()}
            className="h-[52px] gap-2 rounded-[10px] border-[#FECACA] px-5 text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
          >
            <ShieldOff className="h-4 w-4" aria-hidden="true" />
            Revoke links
          </Button>
        </div>

        {error ? (
          <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {message ? (
          <Alert className="border-[#CBD5E1] bg-[#EEF2F6] text-[#0F172A]">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}

        {url ? (
          <div className="flex flex-wrap items-center gap-6 rounded-[14px] border border-[#CBD5E1] bg-[#EEF2F6] p-4">
            <div className="rounded-xl bg-white p-3 shadow-sm">
              <QRCodeSVG value={url} size={148} />
            </div>
            <div className="min-w-[220px] flex-1 space-y-2">
              <p className="text-sm font-bold text-[#0F172A]">
                Ready for Bed {bedNumber} family phone
              </p>
              <p className="break-all rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#475569]">
                {url}
              </p>
              {expiresAt ? (
                <p className="text-xs text-[#475569]">
                  Expires {new Date(expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copyUrl()}
                  className="h-10 gap-1.5 rounded-[10px] bg-white"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {copied ? "Copied!" : "Copy link"}
                </Button>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-[#EEF2F6]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Open preview
                </a>
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
