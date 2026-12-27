"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Eye, EyeOff, KeyRound, UserPlus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_LABELS, USER_ROLES, type UserRole } from "@/lib/constants";
import { readJsonSafe, type AdminStaffRow } from "@/lib/admin";

interface StaffPanelProps {
  currentAdminId: string;
}

export function AdminStaffPanel({ currentAdminId }: StaffPanelProps) {
  const [staff, setStaff] = useState<AdminStaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  // Create form state
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<UserRole>("nurse");
  const [staffCode, setStaffCode] = useState("");
  const [department, setDepartment] = useState("");
  const [creating, setCreating] = useState(false);

  // One-time temp password banner state
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [showPlaintext, setShowPlaintext] = useState(false);
  const [copied, setCopied] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(id);
  }, [search]);

  const loadStaff = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (debouncedSearch) params.set("q", debouncedSearch);
      const res = await fetch(`/api/admin/staff?${params.toString()}`, { cache: "no-store", signal });
      const body = await readJsonSafe<{ staff?: AdminStaffRow[]; error?: string }>(res);
      if (signal?.aborted) return;
      if (!res.ok) {
        setError(body?.error ?? `Failed to load staff (HTTP ${res.status}).`);
        return;
      }
      setStaff(body?.staff ?? []);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error while loading staff.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [debouncedSearch, roleFilter, statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    const id = window.setTimeout(() => {
      void loadStaff(controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [loadStaff]);

  function openOneTimePassword(pwd: string) {
    setRevealedPassword(pwd);
    setShowPlaintext(false);
    setCopied(false);
    setAcknowledged(false);
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, fullName, role, staffCode, department: department || undefined }),
      });
      const body = await readJsonSafe<{ temporaryPassword?: string; error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Could not create staff account (HTTP ${res.status}).`);
        return;
      }
      if (body?.temporaryPassword) openOneTimePassword(body.temporaryPassword);
      setEmail("");
      setFullName("");
      setStaffCode("");
      setDepartment("");
      await loadStaff();
    } catch {
      setError("Network error while creating staff.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(member: AdminStaffRow) {
    const nextActive = !member.isActive;
    const reason = window.prompt(
      `${nextActive ? "Reactivate" : "Deactivate"} ${member.fullName}? Enter reason:`,
      nextActive ? "Returned to duty" : "Account deactivated by admin",
    );
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    setBusyMemberId(member.id);
    try {
      const res = await fetch(`/api/admin/staff/${member.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: nextActive, reason: reason.trim() }),
      });
      const body = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Could not update account status (HTTP ${res.status}).`);
        return;
      }
      await loadStaff();
    } catch {
      setError("Network error while updating account status.");
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleResetPassword(member: AdminStaffRow) {
    const reason = window.prompt(`Reset password for ${member.fullName}? Enter reason:`, "Requested password reset");
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    setBusyMemberId(member.id);
    try {
      const res = await fetch(`/api/admin/staff/${member.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const body = await readJsonSafe<{ temporaryPassword?: string; error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Could not reset password (HTTP ${res.status}).`);
        return;
      }
      if (body?.temporaryPassword) openOneTimePassword(body.temporaryPassword);
      await loadStaff();
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setBusyMemberId(null);
    }
  }

  async function copyTempPassword() {
    if (!revealedPassword) return;
    try {
      await navigator.clipboard.writeText(revealedPassword);
      setCopied(true);
    } catch {
      setError("Could not copy to clipboard. Reveal and copy manually.");
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {revealedPassword ? (
        <Card className="rounded-[14px] border-amber-400 bg-amber-50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg text-amber-900">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
              Temporary password (shown once)
            </CardTitle>
            <CardDescription className="text-amber-900/90">
              Share securely with the staff member. They will be forced to change it on first login.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                readOnly
                value={showPlaintext ? revealedPassword : "••••••••••••••••"}
                aria-label="One-time temporary password"
                className="min-h-[48px] max-w-xs font-mono bg-white"
              />
              <Button type="button" variant="outline" className="min-h-[48px]" onClick={() => setShowPlaintext((v) => !v)}>
                {showPlaintext ? <EyeOff className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
                {showPlaintext ? "Hide" : "Reveal"}
              </Button>
              <Button type="button" className="min-h-[48px]" onClick={() => void copyTempPassword()}>
                {copied ? <CheckCircle2 className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-amber-900">
                <Checkbox
                  checked={acknowledged}
                  onCheckedChange={(v) => setAcknowledged(Boolean(v))}
                />
                I have copied this temporary password.
              </label>
              <Button
                type="button"
                variant="outline"
                disabled={!acknowledged}
                onClick={() => setRevealedPassword(null)}
              >
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card className="rounded-[14px] border-border-soft bg-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-ink">
            <UserPlus className="h-5 w-5 text-brand" aria-hidden="true" />
            Add staff account
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="staff-name">Full name</Label>
              <Input id="staff-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="min-h-[48px]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-email">Email</Label>
              <Input id="staff-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-[48px]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-code">Staff ID</Label>
              <Input id="staff-code" required placeholder="SJ-NUR-002" value={staffCode} onChange={(e) => setStaffCode(e.target.value)} className="min-h-[48px] font-mono" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-role">Role</Label>
              <select
                id="staff-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="flex min-h-[48px] w-full rounded-[10px] border border-input bg-background px-3 text-base"
              >
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-dept">Department / ward (optional)</Label>
              <Input id="staff-dept" value={department} onChange={(e) => setDepartment(e.target.value)} className="min-h-[48px]" />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={creating} className="min-h-[48px] w-full">
                {creating ? "Creating..." : "Create staff account"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="rounded-[14px] border-border-soft bg-surface">
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="text-lg text-ink">Staff directory</CardTitle>
            <CardDescription>{staff.length} account{staff.length === 1 ? "" : "s"} shown</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Search staff"
              placeholder="Search name, email, ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[44px] w-56"
            />
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="min-h-[44px] rounded-[10px] border border-input bg-background px-3 text-sm"
            >
              <option value="all">All roles</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[44px] rounded-[10px] border border-input bg-background px-3 text-sm"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading staff directory...</p>
          ) : staff.length === 0 ? (
            <p className="text-sm text-muted-foreground">No staff members match the current filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border-soft text-muted-foreground">
                    <th className="py-2.5 pr-3 font-semibold">Staff ID</th>
                    <th className="py-2.5 pr-3 font-semibold">Name / Email</th>
                    <th className="py-2.5 pr-3 font-semibold">Role</th>
                    <th className="py-2.5 pr-3 font-semibold">Department</th>
                    <th className="py-2.5 pr-3 font-semibold">Status</th>
                    <th className="py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft">
                  {staff.map((member) => {
                    const isSelf = member.id === currentAdminId;
                    return (
                      <tr key={member.id}>
                        <td className="py-3 pr-3 font-mono text-xs text-ink">{member.staffCode ?? "—"}</td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-ink">{member.fullName}</div>
                          <div className="text-xs text-muted-foreground">{member.email ?? "No email"}</div>
                        </td>
                        <td className="py-3 pr-3">
                          <Badge variant="neutral">{ROLE_LABELS[member.role]}</Badge>
                        </td>
                        <td className="py-3 pr-3 text-muted-foreground">{member.department ?? "—"}</td>
                        <td className="py-3 pr-3">
                          <Badge variant={member.isActive ? "given" : "overdue"}>
                            {member.isActive ? "Active" : "Inactive"}
                          </Badge>
                          {member.mustResetPassword ? (
                            <span className="ml-2 text-xs text-amber-800">Reset pending</span>
                          ) : null}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyMemberId === member.id}
                              onClick={() => void handleResetPassword(member)}
                            >
                              Reset password
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={member.isActive ? "destructive" : "outline"}
                              disabled={(isSelf && member.isActive) || busyMemberId === member.id}
                              onClick={() => void handleToggleStatus(member)}
                            >
                              {member.isActive ? "Deactivate" : "Reactivate"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
