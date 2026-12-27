# Admin Dashboard Specification (`docs/ADMIN_SPEC.md`)

- **Project:** Sanjeevani (`SyncCare`) — Next.js 16 App Router, TypeScript strict, Tailwind, `shadcn/ui`, Supabase Postgres/Auth/Storage, Sarvam AI SDK
- **Submission Deadline:** Dec 30, 2026 (12:00 AM IST)
- **Status:** Specification only — **no schema migration or application code written yet**
- **Design Decisions Confirmed:**
  1. **Scope Split:** Core MVP = Slices 1–3 (`admin` role, staff, beds, audit, SQL aggregate analytics). Post-Hackathon = Slice 4 (`ai_usage_events` Sarvam telemetry).
  2. **Temp Password Flow:** `must_reset_password` boolean on `staff_profiles` + forced `/reset-password` redirect before accessing role workspace.
  3. **Ward & Bed Model:** Add `ward`, `status` (`'active' | 'maintenance' | 'inactive'`), `maintenance_reason`, `updated_at` on `ward_beds`; keep `active` boolean synced (`status = 'active'`).
  4. **RLS Isolation:** Zero patient-level `SELECT` RLS for `admin`. Occupancy and analytics come exclusively from `SECURITY DEFINER` aggregate RPCs gated to `my_role() = 'admin'`.

---

## 0. Codebase Grounding (Verified vs. Missing)

Several names in the initial prompt differ from the actual schema (`0001_init.sql`–`0010_fix_create_bedside_link.sql`). This spec uses **exact repository names only**:

| Prompt Name | Actual Name in Repo | Status |
|---|---|---|
| `profiles` | `staff_profiles` | Exists: `(id, full_name, role)`. **Missing:** `staff_code`, `department`, `is_active`, `must_reset_password`, `created_at`, `updated_at`. |
| `beds` | `ward_beds` | Exists: `(id, label, active, created_at)`. **Missing:** `ward`, `status`, `maintenance_reason`, `updated_at`. |
| `orders` | `medication_orders` | Exists (`admission_id`, `status`: `prescribed`, `dispensed`, `stopped`, `completed`, `dispensed_at`, `created_at`). |
| `doses` | `dose_events` | Exists (`order_id`, `due_at`, `status`: `due`, `given`, `held`, `missed`, `cancelled`, `recorded_at`, `reason`). |
| `family_guides` | `bedside_instructions` | Exists (`admission_id`, `language`, `version`, `checks`, `status`: `draft`, `approved`, `stale`, `approved_at`). |
| `family_questions` | `questions` | Exists (`admission_id`, `urgent`, `status`: `open`, `answered`, `closed`, `replied_at`, `created_at`). |
| `bedside_links` | `bedside_links` | Exists (PK is `token_hash text`, no `id` column; `admission_id`, `expires_at`, `revoked_at`, `created_at`). |
| `patient_documents` | `patient_documents` + `patient_document_versions` | Exists (`upload_status`, `verification_status`, `rejection_reason`, `voided_at`). |
| `reception_queries` | `reception_queries` | Exists (`status`: `open`, `resolved`, `referred_clinical`, `category`, `created_at`). |
| `reception_audit_log` | `reception_audit_log` | Exists (RLS enabled, **zero** client policies; RPC write only via `log_reception_audit`). |
| `admin_audit_log` | — | **Missing** (add in `0012_admin_dashboard.sql`). |
| `ai_usage_events` | — | **Missing** (Post-Hackathon `0013_ai_usage_events.sql`). |
| `tests/roles.test.ts` | `tests/role-check.test.ts` | Exists (currently asserts `isUserRole("admin") === false`). |
| `user_role` CHECK | Postgres enum `user_role` | Values: `'doctor'`, `'nurse'`, `'dispensary'`, `'receptionist'` (`0005` added `'receptionist'`). |

**Existing Reusable Infrastructure:**
- `lib/constants.ts`: `USER_ROLES`, `ROLE_HOME`, `ROLE_LABELS`, `SUPPORTED_LANGUAGES` (11 `-IN` locales), `PROTOTYPE_NOTICE`, `APP_NAME`.
- `lib/auth.ts`: `isUserRole`, `roleHomePath`, `requiredRoleForPath`, `canRoleAccessPath`, `resolvePostLoginRedirect`.
- `lib/api.ts`: `requireStaffRole`, `parseJsonBody`, `parseUuidParam`, `safeRpcErrorResponse`.
- `lib/supabase/server.ts`: `createSupabaseServerClient`, `getStaffSession` (React `cache`-wrapped, verifies ES256 JWT via `getClaims()`).
- `lib/supabase/admin.ts`: `createSupabaseAdminClient` (`SUPABASE_SECRET_KEY`, server-only; extend doc comment to permit Auth Admin API user management inside `/api/admin/staff/**` and emergency QR revocation only — never staff SQL RPCs).
- `proxy.ts`: `config.matcher` + `getClaims()` + `my_role()` redirect.
- `components/staff-shell.tsx`: `60px` header, `SanjeevaniLogo`, role badge, `PROTOTYPE_NOTICE`, `SignOutButton`.
- `components/ui/`: `alert`, `badge`, `button`, `card`, `checkbox`, `input`, `label`, `separator`, `textarea`.
- `scripts/seed.ts`: 4 demo staff accounts (`doctor@`, `nurse@`, `dispensary@`, `receptionist@sanjeevani.demo`).

---

## 1. Goals, Non-Goals, and MVP Split

### Goals
- Provide a dedicated `admin` role strictly separated from clinical and reception duties.
- Manage staff accounts without plaintext password storage, hard deletion, or self/last-admin lockout.
- Configure wards and bed lifecycle (`active`, `maintenance`, `inactive`) without disrupting occupied stays.
- Surface aggregate operational, medication-loop, safety/multilingual, and reception analytics with zero unnecessary patient PII.
- Expose a unified, read-only audit timeline (`reception_audit_log` + `admin_audit_log`) and safe emergency controls (force-revoke bedside QR link, deactivate compromised staff account).

### Non-Goals
- `admin` cannot prescribe (`create_order`, `stop_order`), dispense (`dispense_order`), record doses (`record_dose`), write clinical notes, approve/publish guides (`publish_instruction`), reply to family questions (`reply_question`), admit/discharge/transfer patients, or verify/reject documents.
- No hard deletion of `staff_profiles` or `auth.users` rows (preserves FK audit attribution).
- No bulk CSV import, custom role builder, or multi-tenant/hospital-group management.
- No LLM/Sarvam calls inside `/admin` flows.

### MVP vs. Post-Hackathon Split

| Slice | Scope | Target |
|---|---|---|
| **Slice 1** | `0011_add_admin_role.sql` + `0012_admin_dashboard.sql`, `admin` in `USER_ROLES`/`ROLE_HOME`/`ROLE_LABELS`/`lib/auth.ts`/`proxy.ts`/`tests/role-check.test.ts`, `/reset-password` forced-reset flow, `admin@sanjeevani.demo` in `scripts/seed.ts`, `/admin` shell + nav | **Hackathon MVP** |
| **Slice 2** | `/admin/staff` (create/edit/deactivate/reactivate/reset password, one-time password reveal) + `/admin/beds` (ward groups, add bed, rename ward, maintenance/inactive toggle blocked while occupied) | **Hackathon MVP** |
| **Slice 3** | `/admin` overview + `/admin/audit` (unified timeline of `admin_audit_log` + `reception_audit_log`, emergency QR revoke & staff deactivate) + aggregate SQL analytics RPCs (Operations, Medication Loop, Safety & Multilingual, Reception & Documents) | **Hackathon MVP** |
| **Slice 4** | `0013_ai_usage_events.sql`, lightweight instrumentation wrapper in `lib/sarvam/client.ts` (call count, latency, status, fallback — no prompts/PII/audio), `/admin/analytics` Sarvam reliability view | **Post-Hackathon** |

---

## 2. Schema & Migration Plan

### 2.1 `supabase/migrations/0011_add_admin_role.sql` (Standalone Enum Migration)
Postgres forbids referencing a newly added enum literal in the same transaction as `ALTER TYPE ... ADD VALUE`. Mirror `0005_add_receptionist_role.sql`:

```sql
alter type user_role add value if not exists 'admin';
```

### 2.2 `supabase/migrations/0012_admin_dashboard.sql`

#### A. Extend `staff_profiles`
```sql
alter table staff_profiles
  add column if not exists staff_code text unique,
  add column if not exists department text,
  add column if not exists is_active boolean not null default true,
  add column if not exists must_reset_password boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
```
- `staff_code` format enforced in Zod & DB check: `^SJ-(DOC|NUR|DSP|REC|ADM)-\d{3,}$` (nullable only for pre-existing rows until backfilled by seed/admin).
- Update `my_role()` to return `null` when `is_active = false` so deactivated users are immediately denied by **all** RLS policies and RPCs even before JWT expiry:
  ```sql
  create or replace function my_role() returns user_role
  language sql stable security definer set search_path = public as $$
    select role from staff_profiles
    where id = auth.uid() and is_active = true
  $$;
  ```
- Also update `staff_profiles` check in `reception_queries` assignee validation (only active `receptionist` accounts).

#### B. Extend `ward_beds`
```sql
alter table ward_beds
  add column if not exists ward text not null default 'General Ward' check (btrim(ward) <> ''),
  add column if not exists status text not null default 'active'
    check (status in ('active', 'maintenance', 'inactive')),
  add column if not exists maintenance_reason text,
  add column if not exists updated_at timestamptz not null default now();
```
- Keep existing `active boolean` synced via RPC/trigger: `active = (status = 'active')`.
- Backfill: `update ward_beds set status = case when active then 'active' else 'inactive' end;`.
- Check constraint: `status <> 'maintenance' or btrim(coalesce(maintenance_reason, '')) <> ''`.

#### C. Create `admin_audit_log` (Append-Only)
```sql
create table if not exists admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null references staff_profiles(id),
  action text not null check (btrim(action) <> ''),
  target_type text not null check (target_type in ('staff', 'ward_bed', 'bedside_link', 'system')),
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_log_created_at
  on admin_audit_log (created_at desc);
create index if not exists idx_admin_audit_log_target
  on admin_audit_log (target_type, target_id, created_at desc);

alter table admin_audit_log enable row level security;
```
- **No `INSERT`/`UPDATE`/`DELETE` client policies.** Writes go through private helper `log_admin_audit(...)` (revoked from `public`, `anon`, `authenticated`, same pattern as `log_reception_audit`).
- `SELECT` policy: `my_role() = 'admin'`.
- Add `SELECT` policy on existing `reception_audit_log`:
  ```sql
  create policy reception_audit_log_admin_read on reception_audit_log
    for select using (my_role() = 'admin');
  ```

#### D. Last-Active-Admin Guard Trigger
Prevent demoting or deactivating the last active `admin` even via direct SQL or race conditions:
```sql
-- BEFORE UPDATE OR DELETE on staff_profiles:
-- If OLD.role = 'admin' and OLD.is_active = true
-- and (TG_OP = 'DELETE' or NEW.role <> 'admin' or NEW.is_active = false):
-- lock active admin rows (SELECT id FROM staff_profiles WHERE role = 'admin' AND is_active = true FOR UPDATE)
-- if count <= 1 raise exception using errcode = 'P0001', message = 'Cannot deactivate or demote the last active admin.'
```

#### E. Admin RLS Policies (Strict Zero-PII Separation)
| Table | Admin Policy | Notes |
|---|---|---|
| `staff_profiles` | `SELECT` via `my_role() = 'admin'` | Needed for staff directory & audit actor names. |
| `ward_beds` | `SELECT` via `my_role() = 'admin'` | Needed for bed configuration (no patient identity). |
| `admin_audit_log` | `SELECT` via `my_role() = 'admin'` | Append-only, RPC writes only. |
| `reception_audit_log` | `SELECT` via `my_role() = 'admin'` | Read-only. |
| `patients`, `admissions`, `medication_orders`, `dose_events`, `clinical_notes`, `bedside_instructions`, `questions`, `patient_documents`, `patient_document_versions`, `reception_queries`, `bedside_links`, `bedside_ask_rate_limit` | **NO admin policy** | Zero direct patient/clinical row access. |

Also note: add `'admin'` to `staff_profiles_staff_read`? **No** — keep `staff_profiles` scoped so `admin` reads all via `staff_profiles_admin_read`, and existing clinical/reception roles keep reading via `staff_profiles_staff_read`. Never allow `admin` to read `patients` or call clinical RPCs.

#### F. Admin `SECURITY DEFINER` RPCs (`set search_path = public`, `grant execute ... to authenticated`, check `my_role() = 'admin'`)
1. `admin_upsert_staff_profile(p_id uuid, p_full_name text, p_role user_role, p_staff_code text, p_department text, p_is_active boolean, p_must_reset_password boolean, p_action text, p_reason text)` — called server-side after Auth Admin API succeeds (or by admin RPC using authenticated server client; note: `auth.users` create/ban/password update requires `SUPABASE_SECRET_KEY` in route handler, then profile write + `log_admin_audit` runs via authenticated `admin` RPC).
2. `clear_own_must_reset_password()` — allows signed-in user (`auth.uid()`) to set `must_reset_password = false` **only on their own row** after Supabase Auth `updateUser({ password })` succeeds.
3. `admin_list_beds()` — returns `ward_beds` joined with **boolean** `is_occupied` (`exists (select 1 from admissions a where a.bed_id = ward_beds.id and a.status = 'admitted')`). **Zero patient name/UHID/admission ID exposed.**
4. `admin_create_bed(p_label text, p_ward text)` — creates bed (`status = 'active'`, `active = true`), logs `bed.created`.
5. `admin_update_bed(p_bed_id uuid, p_label text, p_ward text, p_status text, p_maintenance_reason text)` — blocks `status in ('maintenance', 'inactive')` when an `admitted` stay exists on that bed (`P0001`: `"Cannot set occupied bed to maintenance or inactive."`), syncs `active = (p_status = 'active')`, logs `bed.updated` / `bed.status_changed`.
6. `admin_revoke_bedside_link(p_token_hash text, p_reason text)` — sets `revoked_at = now()` where `revoked_at is null`, logs `bedside_link.revoked` with non-empty `reason`.
7. `admin_list_active_bedside_links()` — returns non-PII summary (`token_hash` prefix/hash, `bed_label`, `ward`, `expires_at`, `created_at`) for emergency revocation without exposing patient names or UHID.
8. `admin_get_analytics(p_days int default 7)` — single aggregate JSONB RPC (clamps `p_days` between `1` and `90`), returning:
   - **Operations:** `total_beds`, `active_beds`, `maintenance_beds`, `inactive_beds`, `occupied_beds`, `occupancy_pct`, `admissions_today`, `discharges_today`, `admissions_window`, `discharges_window`, `cancelled_window`, `avg_length_of_stay_hours`, `daily_series[]` (`date`, `admissions`, `discharges`).
   - **Medication Loop:** `orders_by_status` (`prescribed`, `dispensed`, `stopped`, `completed`), `avg_dispense_turnaround_min` (`avg(dispensed_at - created_at)` for dispensed orders in window), `overdue_doses_gt30m` (`status = 'due' and due_at < now() - interval '30 minutes'`), `dose_counts_window` (`given`, `held`, `missed`, `cancelled`), `held_rate_pct`, `missed_rate_pct`.
   - **Safety & Multilingual Family Care:** `guides_passed_count`, `guides_blocked_count` (`checks->>'ok' = 'true'` vs `'false'`), `safety_pass_rate_pct`, `approved_guides_by_locale` (`jsonb` map across 11 locales), `active_bedside_links`, `questions_answered_window`, `questions_closed_window`, `questions_urgent_open`.
   - **Reception & Documents:** `queries_by_status` (`open`, `resolved`, `referred_clinical`), `docs_pending_verification`, `docs_verified_window`, `docs_rejected_window`, `top_rejection_reasons[]` (top 5 trimmed reason strings + counts).
   - **Sarvam AI (MVP placeholder):** `{ tracked: false, reason: "ai_usage_events scheduled for Slice 4" }`.
9. `admin_list_audit_timeline(p_source text default 'all', p_action text default null, p_actor uuid default null, p_limit int default 50, p_offset int default 0)` — `UNION ALL` over `admin_audit_log` and `reception_audit_log` joined to `staff_profiles` (`full_name`, `role`, `staff_code`), ordered by `created_at desc`.

### 2.3 Post-Hackathon `supabase/migrations/0013_ai_usage_events.sql`
Lightweight ledger written strictly server-side (`service_role` insert only; `admin` `SELECT` only):
```sql
create table if not exists ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'sarvam',
  model text not null,          -- saaras:v4 | bulbul:v4-flash | mayura:v1 | sarvam-translate:v1 | sarvam-105b | sarvam-105b-conversations | sarvam-prism | docAi | dictate
  feature text not null,        -- transcribe | order_extract | translate | back_translate | tts | note_feedback | family_triage | query_triage | doc_classify | doc_extract | reception_dictate
  status text not null check (status in ('ok', 'error', 'fallback', 'timeout')),
  latency_ms int not null check (latency_ms >= 0),
  http_status int,
  error_code text,              -- short redacted code only, NEVER prompt/transcript/PII
  cached boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_usage_events_created_at on ai_usage_events (created_at desc);
create index if not exists idx_ai_usage_events_model_status on ai_usage_events (model, status, created_at desc);
alter table ai_usage_events enable row level security;
create policy ai_usage_events_admin_read on ai_usage_events for select using (my_role() = 'admin');
```

---

## 3. Route Map, Auth Updates & API Contracts

### 3.1 Existing File Updates (Slice 1)
- `lib/constants.ts`: add `"admin"` to `USER_ROLES`, `admin: "/admin"` to `ROLE_HOME`, `admin: "Admin"` to `ROLE_LABELS`.
- `lib/auth.ts`: update `requiredRoleForPath(pathname)` to map `/admin` and `/admin/*` -> `"admin"`.
- `lib/supabase/server.ts`: extend `StaffSession` with `isActive: boolean` and `mustResetPassword: boolean`; reject inactive profiles (`return null`).
- `proxy.ts`:
  - Add `"/admin/:path*"` and `"/reset-password"` to `config.matcher`.
  - If authenticated and `must_reset_password === true` and `pathname !== "/reset-password"`, redirect to `/reset-password`.
- `tests/role-check.test.ts`: flip `isUserRole("admin")` to `true`, add `/admin` & `/admin/staff` allow/deny matrix assertions across all 5 roles.
- `scripts/seed.ts`: add `admin@sanjeevani.demo` (`SJ-ADM-001`, `Admin User`, `role: "admin"`, `is_active: true`, `must_reset_password: false`) and backfill `staff_code` for existing 4 demo accounts.

### 3.2 App Router Pages
| Route | Layout / Guard | Purpose |
|---|---|---|
| `/reset-password` | Authenticated user with `must_reset_password = true` | Forced password change before accessing role workspace. |
| `/admin` | `app/admin/layout.tsx` (`getStaffSession()`, requires `role === "admin"`, wraps `<StaffShell>` + `<AdminNav />`) | Overview KPIs: Operations, Medication Loop, Safety & Multilingual, Reception & Documents. |
| `/admin/staff` | Same admin layout | Staff directory, search/filter, create account, edit metadata/role, deactivate/reactivate, reset temp password. |
| `/admin/beds` | Same admin layout | Wards & bed list with live occupancy badge, add bed, rename ward, toggle maintenance/inactive. |
| `/admin/audit` | Same admin layout | Unified read-only timeline (`admin_audit_log` + `reception_audit_log`), filters, emergency QR revoke & staff deactivate. |
| `/admin/analytics` *(Slice 4)* | Same admin layout | Detailed trends + Sarvam AI usage/latency/error reliability. |

### 3.3 API Route Contracts (All require `requireStaffRole(["admin"])` + `parseJsonBody` Zod + `Cache-Control: no-store`)

| Endpoint | Method | Zod Input Schema | Behavior / Response |
|---|---|---|---|
| `/api/auth/complete-password-reset` | `POST` | `{ password: z.string().min(10).max(128) }` | Authenticated (any role with `must_reset_password = true`). Calls `supabase.auth.updateUser({ password })` then `clear_own_must_reset_password()`. Never logs password. |
| `/api/admin/staff` | `GET` | Query: `role?`, `status?`, `q?` | Lists `staff_profiles` merged with Auth `email` / `banned_until` (never returns hashes or tokens). |
| `/api/admin/staff` | `POST` | `{ email: z.string().email(), fullName: z.string().min(2).max(100), role: z.enum(USER_ROLES), staffCode: z.string().regex(/^SJ-(DOC|NUR|DSP|REC|ADM)-\d{3,}$/), department: z.string().max(80).optional() }` | Generates CSPRNG 16-char temp password (`crypto.randomBytes`), creates Auth user via Admin API (`email_confirm: true`, `app_metadata: { role }`), calls `admin_upsert_staff_profile(..., must_reset_password: true, action: "staff.created")`. **Returns `{ staff, temporaryPassword }` once.** Never logs `temporaryPassword`. |
| `/api/admin/staff/[id]` | `PATCH` | `{ fullName?, role?, department?, staffCode? }` | Checks UUID param. Prevents demoting self or last active admin. Updates `app_metadata.role` via Admin API if role changed, then calls `admin_upsert_staff_profile`. |
| `/api/admin/staff/[id]/status` | `POST` | `{ active: z.boolean(), reason: z.string().min(3).max(240) }` | Blocks self-deactivation and last active admin. Deactivate sets Auth `ban_duration: "876000h"` + `is_active: false`; reactivate sets `ban_duration: "none"` + `is_active: true`. Logs `staff.deactivated` / `staff.reactivated`. |
| `/api/admin/staff/[id]/reset-password` | `POST` | `{ reason: z.string().min(3).max(240) }` | Generates new CSPRNG 16-char temp password, updates Auth user password + sets `must_reset_password: true`, logs `staff.password_reset` (never logs password). Returns `{ temporaryPassword }` once. |
| `/api/admin/beds` | `GET` | — | Calls `admin_list_beds()` (returns `ward`, `label`, `status`, `maintenance_reason`, `is_occupied`). |
| `/api/admin/beds` | `POST` | `{ label: z.string().min(1).max(32), ward: z.string().min(1).max(80) }` | Calls `admin_create_bed`. |
| `/api/admin/beds/[id]` | `PATCH` | `{ label?, ward?, status?: z.enum(["active","maintenance","inactive"]), maintenanceReason?: z.string().max(200) }` | Calls `admin_update_bed` (returns 400 `P0001` if bed is occupied when setting maintenance/inactive). |
| `/api/admin/analytics` | `GET` | Query: `days` (`1..90`, default `7`) | Calls `admin_get_analytics(days)`. |
| `/api/admin/audit` | `GET` | Query: `source` (`all\|admin\|reception`), `action?`, `actor?`, `limit` (`1..100`), `offset` | Calls `admin_list_audit_timeline`. |
| `/api/admin/bedside-links` | `GET` | — | Calls `admin_list_active_bedside_links()` (non-PII summary). |
| `/api/admin/bedside-links/revoke` | `POST` | `{ tokenHash: z.string().min(16).max(128), reason: z.string().min(3).max(240) }` | Calls `admin_revoke_bedside_link`. |

---

## 4. UI Layout & Design Tokens (`DESIGN.md` + `shadcn/ui`)

- **Shell:** Reuse `<StaffShell role="admin" fullName={session.fullName}>` (`60px` header, Porcelain canvas `#EEF2F6`, `PROTOTYPE_NOTICE` badge, `SignOutButton`).
- **Sub-nav (`components/admin/admin-nav.tsx`):** Mirrors `ReceptionNav` pill bar (`Overview`, `Staff`, `Beds`, `Audit`, plus `Analytics` in Slice 4) with `lucide-react` icons and `aria-current="page"`.
- **Palette & Status (color + icon + text label, never hue alone):**
  - Surface `#FFFFFF`, border `#CBD5E1`, ink `#0F172A`, muted `#475569`, brand navy `#0F3D6E`, cerulean action `#0B5CAD` / soft `#E8F1FA`.
  - Active/OK: `#065F46` on `#D1FAE5`. Waiting/Maintenance: `#92400E` on `#FEF3C7`. Occupied/Info: `#0369A1` on `#E0F2FE`. Overdue/Alert/Inactive: `#991B1B` on `#FEE2E2`.
- **Typography & Sizing:** `Noto Sans`, `tabular-nums` for KPI counters and timestamps (IST `Asia/Kolkata`), min `16px` body, min `52px` button/input height on staff tablet (`1024–1280px`). Radius: cards `14px`, buttons/inputs `10px`, pills `9999px`.
- **Components:** Reuse existing `components/ui/{alert,badge,button,card,checkbox,input,label,separator,textarea}`. Add only minimal table/dialog/select styling using Tailwind tokens (no new heavy chart library for MVP — clean horizontal bar meters + `tabular-nums` KPI cards; optional `recharts` in Slice 4).
- **One-Time Password Modal:** High-contrast alert banner (`"Shown once — copy now"`), monospace masked/reveal toggle, Copy button, explicit Acknowledge checkbox before closing.
- **Responsive Layout:** Desktop/tablet (`1024–1280px`): 4-col KPI grid, clean table rows for staff/audit, grouped ward cards for beds. Phone (`375–430px`): single-column stacked cards, horizontal-scroll pill nav.

---

## 5. Security & Edge-Case Checklist

- [ ] **No plaintext password storage or logging:** Temporary password generated via `crypto.randomBytes`, returned once with `Cache-Control: no-store`, never written to DB, audit `metadata`, or `console.log`.
- [ ] **No hard delete of staff:** Deactivation bans Auth session (`ban_duration: "876000h"`) and flips `staff_profiles.is_active = false`, preserving every FK reference in `medication_orders`, `dose_events`, `bedside_instructions`, `reception_audit_log`, and `admin_audit_log`.
- [ ] **Immediate revocation via `my_role()`:** Returning `null` for `is_active = false` blocks deactivated users on every RLS policy and RPC even while their ES256 JWT is still cached.
- [ ] **Last-active-admin & self-lockout guard:** Both API routes **and** a DB `BEFORE UPDATE OR DELETE` trigger with row locking (`FOR UPDATE`) block demoting or deactivating the last active `admin` or oneself.
- [ ] **Zero clinical write access:** Verify every existing clinical/reception RPC checks exact non-admin role (none allow `admin`).
- [ ] **Zero patient PII exposure:** Admin has no `SELECT` policy on `patients`, `admissions`, `clinical_notes`, `medication_orders`, `dose_events`, `bedside_instructions`, `questions`, `patient_documents`, or `reception_queries`.
- [ ] **Occupied bed guard:** `admin_update_bed` blocks setting `maintenance` or `inactive` while an `admitted` stay occupies the bed.
- [ ] **Server-only secrets:** `SUPABASE_SECRET_KEY` and `SARVAM_API_KEY` stay strictly in `server-only` modules; `createSupabaseAdminClient()` is used **only** for Auth Admin API calls inside `/api/admin/staff/**`.
- [ ] **Zod + UUID + safe error handling:** Every route uses `parseJsonBody`, `parseUuidParam`, `requireStaffRole(["admin"])`, and `safeRpcErrorResponse`.

---

## 6. Acceptance Tests

1. **Role checks (`tests/role-check.test.ts`):**
   - `isUserRole("admin") === true`.
   - `requiredRoleForPath("/admin")` and `"/admin/staff"` return `"admin"`.
   - `admin` denied `/doctor`, `/nurse`, `/dispensary`, `/reception`; non-admins denied `/admin/*`.
2. **Last-admin & self-lockout guard:**
   - Attempting to deactivate or demote the sole active `admin` returns 400 (`P0001`).
   - Attempting to deactivate self returns 400.
   - Concurrent deactivation of 2 admins leaves 1 active admin (row-lock trigger).
3. **Deactivation & audit attribution:**
   - Deactivated user's `my_role()` returns `null` immediately.
   - Historical `medication_orders.prescribed_by` and `admin_audit_log.actor` remain intact.
4. **Password reset non-leakage:**
   - Response includes `temporaryPassword` once with `Cache-Control: no-store`.
   - `admin_audit_log.metadata` contains zero password fields.
   - User with `must_reset_password = true` is redirected to `/reset-password` and blocked from role workspace until cleared.
5. **Occupied bed guard:**
   - Setting an occupied bed to `maintenance` or `inactive` fails with 400 (`P0001`); unoccupied bed succeeds and syncs `active = (status = 'active')`.
6. **Analytics correctness & zero PII:**
   - `admin_get_analytics` returns exact counts/percentages matching seeded state, with zero patient names/UHID/diagnosis fields in output.
   - Admin `SELECT` on `patients` / `admissions` / `clinical_notes` returns 0 rows (RLS deny).
7. **Audit & emergency revoke:**
   - `admin_list_audit_timeline` merges `admin_audit_log` + `reception_audit_log` ordered by `created_at desc`.
   - `admin_revoke_bedside_link` sets `revoked_at` and writes an `admin_audit_log` row with reason.

---

## 7. Phased Vertical Slices (Ready for GitHub Issues)

### Issue 1 — `feat(admin): add admin role, migrations 0011–0012, auth guards & forced password reset` (Slice 1)
- `supabase/migrations/0011_add_admin_role.sql` (enum value only)
- `supabase/migrations/0012_admin_dashboard.sql` (`staff_profiles` & `ward_beds` columns, `admin_audit_log`, `reception_audit_log` admin read, `my_role()` active check, last-admin trigger, admin RPCs)
- `lib/constants.ts`, `lib/auth.ts`, `lib/supabase/server.ts`, `proxy.ts`, `scripts/seed.ts`, `tests/role-check.test.ts`
- `/reset-password` + `POST /api/auth/complete-password-reset`
- `app/admin/layout.tsx` + `components/admin/admin-nav.tsx`

### Issue 2 — `feat(admin): staff management (/admin/staff) & ward/bed configuration (/admin/beds)` (Slice 2)
- `/api/admin/staff/**` (create, edit, status, reset-password) + `/admin/staff` UI with one-time password reveal dialog
- `/api/admin/beds/**` (list, create, update) + `/admin/beds` UI grouped by ward with occupied-bed guard

### Issue 3 — `feat(admin): analytics overview (/admin) & unified audit timeline (/admin/audit)` (Slice 3)
- `/api/admin/analytics` + `/admin` KPI cards & horizontal bar breakdowns (no PII)
- `/api/admin/audit`, `/api/admin/bedside-links`, `/api/admin/bedside-links/revoke` + `/admin/audit` timeline & emergency revoke/deactivate controls

### Issue 4 *(Post-Hackathon)* — `feat(admin): Sarvam AI usage telemetry (ai_usage_events & /admin/analytics)` (Slice 4)
- `supabase/migrations/0013_ai_usage_events.sql`
- Redacted latency/status/fallback wrapper in `lib/sarvam/client.ts`
- `/admin/analytics` Sarvam reliability view
