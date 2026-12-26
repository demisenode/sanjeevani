"use client";

import { useState } from "react";
import { FileText, ExternalLink, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DOCUMENT_CATEGORY_LABELS,
  type DocumentCategory,
} from "@/lib/documents";
import { formatDateTimeIST } from "@/lib/orders";

export interface PatientDocumentVersionRow {
  id: string;
  version: number;
  original_file_name: string;
  mime_type: string;
  size_bytes: number;
  upload_status?: string;
  verification_status: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  voided_at?: string | null;
  void_reason?: string | null;
  created_at?: string;
}

export interface PatientDocumentRow {
  id: string;
  admission_id: string;
  category: string;
  label: string;
  created_at?: string;
  patient_document_versions: PatientDocumentVersionRow[];
}

interface PatientDocumentsPanelProps {
  documents: PatientDocumentRow[];
  bedNumber: string;
}

function VerificationBadge({ status }: { status: string }) {
  if (status === "verified") {
    return <Badge variant="given">Verified</Badge>;
  }
  if (status === "rejected") {
    return <Badge variant="overdue">Rejected</Badge>;
  }
  return <Badge variant="prescribed">Pending verification</Badge>;
}

export function PatientDocumentsPanel({ documents, bedNumber }: PatientDocumentsPanelProps) {
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const readyDocuments = documents
    .map((doc) => ({
      ...doc,
      versions: (doc.patient_document_versions ?? [])
        .filter((version) => (version.upload_status ?? "ready") === "ready")
        .sort((a, b) => b.version - a.version),
    }))
    .filter((doc) => doc.versions.length > 0);

  async function openVersion(versionId: string) {
    setError(null);
    setOpeningId(versionId);
    try {
      const response = await fetch(`/api/patient-documents/${versionId}/url`);
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        setError(payload.error ?? "Could not open document.");
        return;
      }
      window.open(payload.url, "_blank", "noopener,noreferrer");
    } catch {
      setError("Network error while opening document.");
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-brand" aria-hidden="true" />
              Patient documents · Bed {bedNumber}
            </CardTitle>
            <CardDescription className="mt-1">
              Read-only. Reception uploads and verifies documents; clinical staff can view ready
              versions.
            </CardDescription>
          </div>
          <Badge variant="neutral" className="font-mono tabular-nums">
            {readyDocuments.length} documents
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {readyDocuments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No verified-ready documents uploaded for this stay yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {readyDocuments.map((doc) => (
              <li key={doc.id} className="space-y-2 rounded-[16px] border border-border-soft bg-canvas p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                    {DOCUMENT_CATEGORY_LABELS[doc.category as DocumentCategory] ?? doc.category}
                  </span>
                  <span className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {doc.label}
                  </span>
                </div>
                <ul className="space-y-2">
                  {doc.versions.map((version) => (
                    <li
                      key={version.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border-soft bg-surface px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold [overflow-wrap:anywhere] text-ink">
                          v{version.version} · {version.original_file_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {version.created_at
                            ? `Uploaded ${formatDateTimeIST(version.created_at)} IST · `
                            : ""}
                          {Math.max(1, Math.round(version.size_bytes / 1024))} KB
                        </p>
                        {version.verification_status === "rejected" && version.rejection_reason ? (
                          <p className="text-xs font-medium text-danger-ink">
                            Rejected: {version.rejection_reason}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <VerificationBadge status={version.verification_status} />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={openingId === version.id}
                          onClick={() => void openVersion(version.id)}
                          className="min-h-10"
                        >
                          {openingId === version.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          View
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
