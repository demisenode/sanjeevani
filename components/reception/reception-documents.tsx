"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PATIENT_DOCUMENTS_BUCKET } from "@/lib/constants";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_BYTES,
  uploadIntentSchema,
  type DocumentCategory,
  type DocumentMimeType,
} from "@/lib/documents";
import { formatDateTimeIST } from "@/lib/orders";
import {
  checkPatientNameMatch,
  type DocAiJobKind,
  type DocClassifySuggestion,
  type DocExtractedField,
} from "@/lib/reception-ai";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface VersionAnalysisState {
  running: boolean;
  statusText: string | null;
  error: string | null;
  classification: DocClassifySuggestion | null;
  extractedFields: DocExtractedField[];
}

export interface ReceptionDocumentVersion {
  id: string;
  version: number;
  original_file_name: string;
  mime_type: string;
  size_bytes: number;
  verification_status: string;
  uploaded_by_name: string;
  uploaded_at: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
}

export interface ReceptionDocument {
  id: string;
  admission_id: string;
  admission_status: string;
  patient_name: string;
  patient_uhid: string;
  bed_label: string;
  category: string;
  label: string;
  created_at: string;
  versions: ReceptionDocumentVersion[];
}

export interface ReceptionUploadAdmission {
  id: string;
  label: string;
  status: string;
}

interface ReceptionDocumentsProps {
  documents: ReceptionDocument[];
  uploadableAdmissions: ReceptionUploadAdmission[];
  allAdmissions: ReceptionUploadAdmission[];
}

function inferMimeFromName(fileName: string): DocumentMimeType | "" {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  return "";
}

function verificationBadge(status: string) {
  if (status === "verified") return <Badge variant="given">Verified</Badge>;
  if (status === "rejected") return <Badge variant="overdue">Rejected</Badge>;
  return <Badge variant="prescribed">Pending verification</Badge>;
}

export function ReceptionDocuments({
  documents,
  uploadableAdmissions,
  allAdmissions,
}: ReceptionDocumentsProps) {
  useRealtimeRefresh(
    ["patient_documents", "patient_document_versions", "admissions"],
    "reception-documents-updates",
  );
  const router = useRouter();
  const uploadCardRef = useRef<HTMLDivElement | null>(null);
  const [admissionId, setAdmissionId] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("identity_proof");
  const [label, setLabel] = useState("");
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [filterAdmission, setFilterAdmission] = useState("all");
  const [filterSearch, setFilterSearch] = useState("");
  const [busyVersionId, setBusyVersionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reasonAction, setReasonAction] = useState<{
    versionId: string;
    kind: "reject" | "void";
  } | null>(null);
  const [reasonInput, setReasonInput] = useState("");
  const [analysisByVersion, setAnalysisByVersion] = useState<Record<string, VersionAnalysisState>>({});
  const mountedRef = useRef(true);
  const pollAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    pollAbortRef.current = controller;
    return () => {
      mountedRef.current = false;
      controller.abort();
    };
  }, []);

  const versionDocLabel = documentId
    ? documents.find((doc) => doc.id === documentId)?.label ?? "existing document"
    : null;

  const filteredDocuments = useMemo(() => {
    const search = filterSearch.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filterAdmission !== "all" && doc.admission_id !== filterAdmission) return false;
      if (!search) return true;
      return (
        doc.label.toLowerCase().includes(search) ||
        doc.patient_name.toLowerCase().includes(search) ||
        doc.patient_uhid.toLowerCase().includes(search) ||
        doc.bed_label.toLowerCase().includes(search)
      );
    });
  }, [documents, filterAdmission, filterSearch]);

  function startNewVersion(doc: ReceptionDocument) {
    setDocumentId(doc.id);
    setAdmissionId(doc.admission_id);
    setCategory(doc.category as DocumentCategory);
    setLabel(doc.label);
    setUploadError(null);
    uploadCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearNewVersion() {
    setDocumentId(null);
    setAdmissionId("");
    setLabel("");
    setFile(null);
    setFileInputKey((key) => key + 1);
  }

  async function uploadDocument() {
    setUploadError(null);
    if (!admissionId) {
      setUploadError("Select the admitted or discharged stay.");
      return;
    }
    if (!file) {
      setUploadError("Choose a PDF, JPEG, or PNG file.");
      return;
    }
    const mimeType = (file.type || inferMimeFromName(file.name)) as DocumentMimeType | "";
    if (!mimeType || !(DOCUMENT_MIME_TYPES as readonly string[]).includes(mimeType)) {
      setUploadError("Only PDF, JPEG, and PNG files are allowed.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) {
      setUploadError("File must be between 1 byte and 10 MB.");
      return;
    }
    const parsedIntent = uploadIntentSchema.safeParse({
      admissionId,
      category,
      label,
      documentId: documentId ?? undefined,
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
    });
    if (!parsedIntent.success) {
      setUploadError(parsedIntent.error.issues[0]?.message ?? "Check upload details.");
      return;
    }

    setUploading(true);
    let versionId: string | null = null;
    try {
      const intentResponse = await fetch("/api/reception/documents/upload-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsedIntent.data),
      });
      const intent = (await intentResponse.json()) as {
        versionId?: string;
        storagePath?: string;
        token?: string;
        mimeType?: string;
        error?: string;
      };
      if (!intentResponse.ok || !intent.versionId || !intent.storagePath || !intent.token) {
        const msg = intent.error ?? "Could not prepare document upload.";
        setUploadError(msg);
        toast.error(msg);
        return;
      }
      versionId = intent.versionId;

      const supabase = createSupabaseBrowserClient();
      const { error: storageError } = await supabase.storage
        .from(PATIENT_DOCUMENTS_BUCKET)
        .uploadToSignedUrl(intent.storagePath, intent.token, file, {
          contentType: intent.mimeType ?? mimeType,
        });

      const finalizeResponse = await fetch("/api/reception/documents/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId }),
      });
      const finalized = (await finalizeResponse.json()) as { ok?: boolean; error?: string };
      if (storageError) {
        const msg = "Upload failed. The document version was marked invalid and hidden.";
        setUploadError(msg);
        toast.error(msg);
        return;
      }
      if (!finalizeResponse.ok || !finalized.ok) {
        const msg = finalized.error ?? "Uploaded file failed validation.";
        setUploadError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Document uploaded and finalized. Pending verification.");
      setFile(null);
      setFileInputKey((key) => key + 1);
      if (!documentId) {
        setLabel("");
      } else {
        setDocumentId(null);
      }
      router.refresh();
    } catch {
      setUploadError("Network error while uploading document.");
      toast.error("Network error while uploading document.");
    } finally {
      setUploading(false);
    }
  }

  async function runVersionAction(versionId: string) {
    setActionError(null);
    setBusyVersionId(versionId);
    try {
      const response = await fetch(`/api/reception/documents/${versionId}/verify`, {
        method: "POST",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not verify document.";
        setActionError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Document marked verified.");
      router.refresh();
    } catch {
      setActionError("Network error while verifying document.");
      toast.error("Network error while verifying document.");
    } finally {
      setBusyVersionId(null);
    }
  }

  async function submitReasonAction() {
    if (!reasonAction) return;
    const reason = reasonInput.trim();
    if (!reason) {
      setActionError(reasonAction.kind === "reject" ? "Rejection reason required." : "Void reason required.");
      return;
    }
    setActionError(null);
    setBusyVersionId(reasonAction.versionId);
    try {
      const response = await fetch(
        `/api/reception/documents/${reasonAction.versionId}/${reasonAction.kind}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not update document.";
        setActionError(msg);
        toast.error(msg);
        return;
      }
      toast.success(reasonAction.kind === "reject" ? "Document rejected." : "Document version voided.");
      setReasonAction(null);
      setReasonInput("");
      router.refresh();
    } catch {
      setActionError("Network error while updating document.");
      toast.error("Network error while updating document.");
    } finally {
      setBusyVersionId(null);
    }
  }

  async function viewVersion(versionId: string) {
    setActionError(null);
    setBusyVersionId(versionId);
    try {
      const response = await fetch(`/api/patient-documents/${versionId}/url`);
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        const msg = payload.error ?? "Could not open document.";
        setActionError(msg);
        toast.error(msg);
        return;
      }
      window.open(payload.url, "_blank", "noopener,noreferrer");
    } catch {
      setActionError("Network error while opening document.");
      toast.error("Network error while opening document.");
    } finally {
      setBusyVersionId(null);
    }
  }

  function dismissAnalysis(versionId: string) {
    setAnalysisByVersion((prev) => {
      const next = { ...prev };
      delete next[versionId];
      return next;
    });
  }

  async function waitForPoll(ms: number, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return false;
    return new Promise((resolve) => {
      const onAbort = () => {
        clearTimeout(timer);
        resolve(false);
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve(true);
      }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  async function pollSingleJob(jobId: string, kind: DocAiJobKind, token: string) {
    const signal = pollAbortRef.current?.signal;
    const maxAttempts = 24;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (!mountedRef.current || signal?.aborted) return null;
      try {
        const response = await fetch(
          `/api/reception/documents/analyze/${encodeURIComponent(jobId)}?kind=${kind}&token=${encodeURIComponent(token)}`,
          { signal },
        );
        const payload = (await response.json()) as {
          ok?: boolean;
          terminal?: boolean;
          classification?: DocClassifySuggestion | null;
          extractedFields?: DocExtractedField[];
          errorMessage?: string | null;
          error?: string;
        };
        if (!response.ok || !payload.ok) {
          return {
            errorMessage: payload.error ?? "Could not fetch Sarvam DocAI status.",
            classification: null,
            extractedFields: [] as DocExtractedField[],
          };
        }
        if (payload.terminal) {
          return {
            errorMessage: payload.errorMessage ?? null,
            classification: payload.classification ?? null,
            extractedFields: payload.extractedFields ?? [],
          };
        }
      } catch {
        if (!mountedRef.current || signal?.aborted) return null;
        return {
          errorMessage: "Network error while checking Sarvam DocAI status.",
          classification: null,
          extractedFields: [] as DocExtractedField[],
        };
      }
      if (signal && !(await waitForPoll(2500, signal))) return null;
    }
    return {
      errorMessage: "Analysis timed out. Review the document manually.",
      classification: null,
      extractedFields: [] as DocExtractedField[],
    };
  }

  async function analyzeVersion(versionId: string) {
    if (analysisByVersion[versionId]?.running) return;
    setActionError(null);
    setAnalysisByVersion((prev) => ({
      ...prev,
      [versionId]: {
        running: true,
        statusText: "Submitting to Sarvam DocAI…",
        error: null,
        classification: null,
        extractedFields: [],
      },
    }));

    try {
      const startRes = await fetch(`/api/reception/documents/${versionId}/analyze`, {
        method: "POST",
      });
      const startPayload = (await startRes.json()) as {
        ok?: boolean;
        classifyJobId?: string | null;
        classifyToken?: string | null;
        extractJobId?: string | null;
        extractToken?: string | null;
        error?: string;
      };
      if (!startRes.ok || !startPayload.ok) {
        const msg = startPayload.error ?? "Sarvam DocAI could not start analysis.";
        toast.error(msg);
        if (mountedRef.current) {
          setAnalysisByVersion((prev) => ({
            ...prev,
            [versionId]: {
              running: false,
              statusText: null,
              error: msg,
              classification: null,
              extractedFields: [],
            },
          }));
        }
        return;
      }

      if (mountedRef.current) {
        setAnalysisByVersion((prev) => ({
          ...prev,
          [versionId]: {
            ...prev[versionId],
            statusText: "Reading document layout & fields…",
          },
        }));
      }

      const [classifySettled, extractSettled] = await Promise.allSettled([
        startPayload.classifyJobId && startPayload.classifyToken
          ? pollSingleJob(startPayload.classifyJobId, "classify", startPayload.classifyToken)
          : Promise.resolve(null),
        startPayload.extractJobId && startPayload.extractToken
          ? pollSingleJob(startPayload.extractJobId, "extract", startPayload.extractToken)
          : Promise.resolve(null),
      ]);

      if (!mountedRef.current) return;

      const classifyOutcome =
        classifySettled.status === "fulfilled" ? classifySettled.value : null;
      const extractOutcome =
        extractSettled.status === "fulfilled" ? extractSettled.value : null;

      const errors = [classifyOutcome?.errorMessage, extractOutcome?.errorMessage].filter(
        (msg): msg is string => Boolean(msg),
      );

      setAnalysisByVersion((prev) => ({
        ...prev,
        [versionId]: {
          running: false,
          statusText: null,
          error:
            !classifyOutcome?.classification &&
            !(extractOutcome?.extractedFields?.length) &&
            errors.length > 0
              ? errors[0]
              : errors.length > 0
                ? errors.join(" ")
                : null,
          classification: classifyOutcome?.classification ?? null,
          extractedFields: extractOutcome?.extractedFields ?? [],
        },
      }));
    } catch {
      if (!mountedRef.current) return;
      const msg = "Network error while analyzing document. Verify manually.";
      toast.error(msg);
      setAnalysisByVersion((prev) => ({
        ...prev,
        [versionId]: {
          running: false,
          statusText: null,
          error: msg,
          classification: null,
          extractedFields: [],
        },
      }));
    }
  }

  return (
    <div className="space-y-5 pb-10">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
          Patient documents
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          Versioned uploads for admitted and discharged stays. Verification is a presence/metadata
          check, never clinical sign-off. No hard delete; rejected and voided files keep their
          reason and history.
        </p>
      </div>

      <div ref={uploadCardRef}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5 text-brand" aria-hidden="true" />
              {versionDocLabel ? `Upload new version of “${versionDocLabel}”` : "Upload document"}
            </CardTitle>
            <CardDescription>
              Browser uploads directly to the private bucket via a signed upload URL. Server
              validates actual size and magic bytes before the version becomes visible.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {documentId ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-brand/25 bg-primary-soft px-3.5 py-2.5 text-sm text-brand">
                <span>Adding a new version to an existing document (history preserved).</span>
                <Button type="button" variant="outline" size="sm" onClick={clearNewVersion}>
                  Upload as new document instead
                </Button>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="doc-admission">Stay</Label>
                <select
                  id="doc-admission"
                  value={admissionId}
                  onChange={(event) => setAdmissionId(event.target.value)}
                  disabled={Boolean(documentId)}
                  className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink disabled:opacity-60"
                >
                  <option value="">Select stay…</option>
                  {uploadableAdmissions.map((admission) => (
                    <option key={admission.id} value={admission.id}>
                      {admission.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-category">Category</Label>
                <select
                  id="doc-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value as DocumentCategory)}
                  className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
                >
                  {DOCUMENT_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {DOCUMENT_CATEGORY_LABELS[value]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-label">Document label</Label>
                <Input
                  id="doc-label"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="e.g. Aadhaar copy"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-file">File (PDF, JPEG, PNG · max 10 MB)</Label>
                <Input
                  key={fileInputKey}
                  id="doc-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </div>
            </div>

            {uploadError ? (
              <Alert variant="destructive">
                <AlertDescription>{uploadError}</AlertDescription>
              </Alert>
            ) : null}

            <Button type="button" size="lg" disabled={uploading} onClick={() => void uploadDocument()}>
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              {uploading ? "Uploading & validating…" : "Upload document"}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Document files</CardTitle>
              <CardDescription>
                Only finalized ready versions are visible here. Incomplete or invalid uploads stay
                hidden.
              </CardDescription>
            </div>
            <Badge variant="neutral" className="font-mono tabular-nums">
              {filteredDocuments.length} documents
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              aria-label="Filter by stay"
              value={filterAdmission}
              onChange={(event) => setFilterAdmission(event.target.value)}
              className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
            >
              <option value="all">All stays</option>
              {allAdmissions.map((admission) => (
                <option key={admission.id} value={admission.id}>
                  {admission.label}
                </option>
              ))}
            </select>
            <Input
              aria-label="Search documents"
              value={filterSearch}
              onChange={(event) => setFilterSearch(event.target.value)}
              placeholder="Search label, patient, UHID, bed"
            />
          </div>

          {actionError ? (
            <Alert variant="destructive">
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          ) : null}

          {filteredDocuments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No ready documents match.</p>
          ) : (
            <ul className="space-y-3">
              {filteredDocuments.map((doc) => {
                const readOnly = doc.admission_status === "cancelled";
                const versions = [...doc.versions].sort((a, b) => b.version - a.version);
                return (
                  <li
                    key={doc.id}
                    className="space-y-3 rounded-[18px] border border-border-soft bg-canvas p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText className="h-4 w-4 text-brand" aria-hidden="true" />
                          <span className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                            {doc.label}
                          </span>
                          <Badge variant="neutral">
                            {DOCUMENT_CATEGORY_LABELS[doc.category as DocumentCategory] ??
                              doc.category}
                          </Badge>
                          {doc.admission_status === "discharged" ? (
                            <Badge variant="given">Discharged</Badge>
                          ) : doc.admission_status === "cancelled" ? (
                            <Badge variant="neutral">Cancelled · read-only</Badge>
                          ) : (
                            <Badge variant="dispensed">Admitted</Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Bed {doc.bed_label} · {doc.patient_name} ·{" "}
                          <span className="font-mono">{doc.patient_uhid}</span>
                        </p>
                      </div>
                      {!readOnly ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => startNewVersion(doc)}
                          className="min-h-10"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Add version
                        </Button>
                      ) : null}
                    </div>

                    <ul className="space-y-2">
                      {versions.map((version) => {
                        const isActionTarget = reasonAction?.versionId === version.id;
                        const busy = busyVersionId === version.id;
                        return (
                          <li
                            key={version.id}
                            className="space-y-2 rounded-[14px] border border-border-soft bg-surface p-3.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold [overflow-wrap:anywhere] text-ink">
                                  v{version.version} · {version.original_file_name}
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {Math.max(1, Math.round(version.size_bytes / 1024))} KB · uploaded{" "}
                                  {formatDateTimeIST(version.uploaded_at)} IST by{" "}
                                  {version.uploaded_by_name}
                                  {version.reviewed_by_name && version.reviewed_at
                                    ? ` · reviewed ${formatDateTimeIST(version.reviewed_at)} IST by ${version.reviewed_by_name}`
                                    : ""}
                                </p>
                                {version.rejection_reason ? (
                                  <p className="mt-1 text-xs font-medium text-danger-ink">
                                    Rejection reason: {version.rejection_reason}
                                  </p>
                                ) : null}
                                {version.voided_at ? (
                                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                                    Voided {formatDateTimeIST(version.voided_at)} IST
                                    {version.void_reason ? ` · ${version.void_reason}` : ""}
                                  </p>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {verificationBadge(version.verification_status)}
                                {version.voided_at ? <Badge variant="neutral">Voided</Badge> : null}
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => void viewVersion(version.id)}
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                View
                              </Button>
                              {!readOnly && !version.voided_at ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busy || Boolean(analysisByVersion[version.id]?.running)}
                                  onClick={() => void analyzeVersion(version.id)}
                                >
                                  {analysisByVersion[version.id]?.running ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                                  )}
                                  {analysisByVersion[version.id]?.running
                                    ? "Analyzing…"
                                    : "Analyze (DocAI)"}
                                </Button>
                              ) : null}
                              {!readOnly &&
                              !version.voided_at &&
                              version.verification_status === "pending" ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void runVersionAction(version.id)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Verify
                                </Button>
                              ) : null}
                              {!readOnly &&
                              !version.voided_at &&
                              version.verification_status !== "rejected" ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => {
                                    setActionError(null);
                                    setReasonAction({ versionId: version.id, kind: "reject" });
                                    setReasonInput("");
                                  }}
                                  className="border-danger-border text-danger-ink hover:bg-danger-bg"
                                >
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Reject
                                </Button>
                              ) : null}
                              {!readOnly && !version.voided_at ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => {
                                    setActionError(null);
                                    setReasonAction({ versionId: version.id, kind: "void" });
                                    setReasonInput("");
                                  }}
                                >
                                  Void version
                                </Button>
                              ) : null}
                            </div>

                            {!version.voided_at && analysisByVersion[version.id] ? (() => {
                              const analysis = analysisByVersion[version.id];
                              const extractedName = analysis.extractedFields.find(
                                (field) => field.key === "person_name",
                              )?.value;
                              const nameMatch = checkPatientNameMatch(
                                extractedName,
                                doc.patient_name,
                              );
                              const categoryMismatch =
                                analysis.classification?.category &&
                                analysis.classification.category !== doc.category;
                              return (
                                <div
                                  role="status"
                                  aria-live="polite"
                                  className="space-y-2 rounded-[12px] border border-brand/25 bg-primary-soft p-3 text-sm"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
                                      <span className="font-semibold text-ink">
                                        Sarvam DocAI preview (draft — verify manually)
                                      </span>
                                      {analysis.classification?.reviewRequired ? (
                                        <Badge variant="prescribed">Review required</Badge>
                                      ) : null}
                                    </div>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      aria-label="Dismiss DocAI preview"
                                      onClick={() => dismissAnalysis(version.id)}
                                    >
                                      <X className="h-4 w-4" aria-hidden="true" />
                                      Dismiss
                                    </Button>
                                  </div>
                                  {analysis.running && analysis.statusText ? (
                                    <p className="text-xs text-muted-foreground">
                                      {analysis.statusText}
                                    </p>
                                  ) : null}
                                  {analysis.error ? (
                                    <p className="text-xs font-medium text-danger-ink">
                                      {analysis.error}
                                    </p>
                                  ) : null}
                                  {analysis.classification ? (
                                    <div className="text-xs text-ink">
                                      Suggested category:{" "}
                                      <span className="font-semibold">
                                        {analysis.classification.category
                                          ? DOCUMENT_CATEGORY_LABELS[analysis.classification.category]
                                          : "Uncertain / unmatched"}
                                      </span>
                                      {analysis.classification.confidence !== null ? (
                                        <span className="text-muted-foreground tabular-nums">
                                          {" "}
                                          ({Math.round(analysis.classification.confidence * 100)}%)
                                        </span>
                                      ) : null}
                                      {categoryMismatch ? (
                                        <span className="ml-2 inline-flex items-center gap-1 font-medium text-danger-ink">
                                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                          Differs from uploaded category
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : null}
                                  {nameMatch.message ? (
                                    <div className="flex items-start gap-1.5 rounded-[10px] border border-danger-border bg-danger-bg px-2.5 py-1.5 text-xs font-medium text-danger-ink">
                                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      <span>{nameMatch.message}</span>
                                    </div>
                                  ) : null}
                                  {analysis.extractedFields.length > 0 ? (
                                    <dl className="grid gap-1.5 sm:grid-cols-2">
                                      {analysis.extractedFields.map((field) => (
                                        <div
                                          key={field.key}
                                          className="rounded-[8px] border border-border-soft bg-surface px-2.5 py-1.5"
                                        >
                                          <dt className="text-[11px] font-medium text-muted-foreground">
                                            {field.label}
                                            {field.confidence !== null ? (
                                              <span className="ml-1 tabular-nums">
                                                · {Math.round(field.confidence * 100)}%
                                              </span>
                                            ) : null}
                                          </dt>
                                          <dd className="text-xs font-semibold [overflow-wrap:anywhere] text-ink">
                                            {field.value}
                                          </dd>
                                        </div>
                                      ))}
                                    </dl>
                                  ) : !analysis.running && !analysis.error ? (
                                    <p className="text-xs text-muted-foreground">
                                      No structured metadata fields extracted.
                                    </p>
                                  ) : null}
                                </div>
                              );
                            })() : null}

                            {isActionTarget ? (
                              <div className="space-y-2 rounded-[12px] border border-border bg-canvas p-3">
                                <Label htmlFor={`reason-${version.id}`}>
                                  {reasonAction.kind === "reject"
                                    ? "Rejection reason (required)"
                                    : "Void reason (required)"}
                                </Label>
                                <Textarea
                                  id={`reason-${version.id}`}
                                  rows={2}
                                  value={reasonInput}
                                  onChange={(event) => setReasonInput(event.target.value)}
                                  placeholder={
                                    reasonAction.kind === "reject"
                                      ? "e.g. Wrong patient name on document"
                                      : "e.g. Duplicate upload"
                                  }
                                />
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => void submitReasonAction()}
                                  >
                                    {busy ? "Saving…" : "Confirm"}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => {
                                      setReasonAction(null);
                                      setReasonInput("");
                                    }}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
