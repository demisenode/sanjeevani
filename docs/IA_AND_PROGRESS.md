# Sanjeevani — Information Architecture & Progress

Last updated: Dec 25, 2026 (Sarvam Year-End Hackathon; submissions close 12 AM IST, Dec 30, 2026).

See also:
- [`docs/REMEDIATION_PLAN.md`](REMEDIATION_PLAN.md) — Approved phase-wise fix & module migration plan.
- [`docs/AUDIT_ISSUES.md`](AUDIT_ISSUES.md) — Full codebase audit, numbered issues, and proposed GitHub issue breakdown.
- [`docs/MODULE_MIGRATION_PLAN.md`](MODULE_MIGRATION_PLAN.md) — Library/module reuse plan.

## Rename note
- App display name and `package.json` name: **Sanjeevani**.
- Repo folder (`SyncCare`) and Supabase project (`sync-care`, ref `cdrsytsulelyyolnmbat`, region `ap-south-1`) stay unchanged.

## Active Design Tokens (`app/globals.css` & `DESIGN.md`)
- Primary brand navy: `#0F3D6E` (`--brand`)
- Action blue: `#0B5CAD` (`--primary`)
- Canvas background: `#EEF2F6` (`--canvas`)
- *Note:* Old teal hexes (`#0F6E6E`, `#F7F9F8`, `#102A2E`, `#4A6467`) still remain in a few `components/ui/*` files and README badge — tracked in `AUDIT_ISSUES.md` #15.

---

## 1. Screen & Component Architecture

| Route | Access | State | Tree / Components |
|---|---|---|---|
| `/` | Public | Done | Server redirect to `/login` or role home |
| `/login` | Public | Done (needs Server Component split) | `app/login/page.tsx` -> `SanjeevaniLogo` (split `LoginForm`) |
| `/doctor` | `doctor` | Done (Day 1–4) | `StaffShell` -> `DoctorWorkspace` (`useRealtimeRefresh`) -> `VoiceOrderDictation`, `InstructionBuilder`, `QrBedsidePanel` (`QRCodeSVG`) |
| `/dispensary` | `dispensary` | Done (Day 1–2) | `StaffShell` -> `DispensaryWorkspace` (`useRealtimeRefresh`) |
| `/nurse` | `nurse` | Done (Day 1–4) | `StaffShell` -> `NurseWorkspace` (`useRealtimeRefresh`) -> `NurseClinicalNotes` + `NurseQuestionsInbox` (`useRealtimeRefresh`) |
| `/b/[token]` | Public (no login) | Done (Day 4) | `PrototypeBanner` + `FamilyBedsideView` (polls `/api/b/[token]/replies`) |

Loading boundaries: `app/doctor/loading.tsx`, `app/dispensary/loading.tsx`, `app/nurse/loading.tsx` -> `components/staff-loading.tsx`.

---

## 2. API Route Map (14 Routes)

| Route | Method | Auth / Role | Supabase Client | Tables / Storage / RPCs | Sarvam AI |
|---|---|---|---|---|---|
| `/api/orders` | `POST` | `doctor` | `server.ts` | `patients` (R), `medication_orders` (R), RPC `create_order` | — |
| `/api/orders/extract` | `POST` | `doctor` | `server.ts` | `patients` (R), `medication_orders` (R) | `sarvam-105b` |
| `/api/orders/[id]/dispense` | `POST` | `dispensary` | `server.ts` | RPC `dispense_order` | — |
| `/api/orders/[id]/stop` | `POST` | `doctor` | `server.ts` | RPC `stop_order` | — |
| `/api/doses/[id]/record` | `POST` | `nurse` | `server.ts` | RPC `record_dose` | — |
| `/api/clinical-notes` | `POST` | `doctor \| nurse` | `server.ts` | `patients` (R), `clinical_notes` (I) | — |
| `/api/sarvam/transcribe` | `POST` | any staff *(fix: restrict to `doctor \| nurse`)* | `server.ts` | `patients` (R), `medication_orders` (R) | `saaras:v4` |
| `/api/instructions/draft` | `POST` | `doctor` | `server.ts` + `admin.ts` *(audit #10)* | `medication_orders` (R), `bedside_instructions` (R/I), `bedside-audio` | `mayura:v1`, `sarvam-translate:v1`, `bulbul:v4-flash` |
| `/api/instructions/publish` | `POST` | `doctor` | `admin.ts` *(audit #10)* | `bedside_instructions` (R/U), `medication_orders` (R) | — |
| `/api/bedside-links` | `POST` | `doctor` | `server.ts` + `admin.ts` | `medication_orders` (R), `bedside_links` (U revoke, I) | — |
| `/api/bedside-links/revoke` | `POST` | `doctor` | `admin.ts` | `bedside_links` (U revoke) | — |
| `/api/questions/[id]/reply` | `POST` | `doctor \| nurse` | `admin.ts` *(audit #10)* | `questions` (R/U), `patients` (R), `bedside-audio` | `mayura:v1`, `bulbul:v4-flash` |
| `/api/b/[token]/ask` | `POST` | bedside token | `admin.ts` | `bedside_links` (R), `questions` (count/I), `bedside_instructions` (R), `bedside-audio` | `saaras:v4` (x2), `sarvam-105b-conversations`, `bulbul:v4-flash` |
| `/api/b/[token]/replies` | `GET` | bedside token | `admin.ts` | `bedside_links` (R), `questions` (R), `bedside_instructions` (R), `bedside-audio` (signed URLs) | — |

Legend: `R` = select, `I` = insert, `U` = update.

---

## 3. Code Layout

- `proxy.ts`: Next.js 16 request proxy (replaces `middleware.ts`). Refreshes Supabase SSR cookies, enforces role redirects, leaves `/b/[token]` public.
- `lib/`:
  - Core: `auth.ts`, `bedside.ts`, `clinical-notes.ts`, `constants.ts`, `env.ts`, `family-guides.ts`, `instructions.ts`, `orders.ts`, `safety-gate.ts`, `utils.ts`
  - Supabase: `lib/supabase/{client,server,admin}.ts`
  - Sarvam: `lib/sarvam/{client,order-extract,tts}.ts`
  - Templates (11 languages): `lib/templates/{index,types,en-IN,hi-IN,ta-IN,bn-IN,gu-IN,kn-IN,ml-IN,mr-IN,od-IN,pa-IN,te-IN}.ts`
- `components/`:
  - Workspaces: `doctor-workspace.tsx`, `dispensary-workspace.tsx`, `nurse-workspace.tsx`, `nurse-clinical-notes.tsx`, `nurse-questions-inbox.tsx`, `family-bedside-view.tsx`
  - Feature widgets: `voice-order-dictation.tsx`, `instruction-builder.tsx`, `qr-bedside-panel.tsx`, `use-realtime-refresh.ts`
  - Shell & shared: `staff-shell.tsx`, `staff-loading.tsx`, `prototype-banner.tsx`, `sign-out-button.tsx`, `sanjeevani-logo.tsx`
  - UI primitives (`components/ui/`): `alert`, `badge`, `button`, `card`, `checkbox`, `input`, `label`, `separator`, `textarea`
- `scripts/`: `seed.ts`, `smoke.ts`
- `tests/` (8 files, 52/52 passing): `bedside.test.ts`, `clinical-notes.test.ts`, `instructions.test.ts`, `order-extract.test.ts`, `orders.test.ts`, `role-check.test.ts`, `safety-gate.test.ts`, `templates.test.ts`

---

## 4. Database Schema & Migrations

- `supabase/migrations/0001_init.sql`:
  - Tables (RLS enabled): `staff_profiles`, `patients`, `medication_orders`, `dose_events`, `clinical_notes`, `bedside_instructions`, `bedside_links` (server-only, no RLS policies), `questions`.
  - RPCs (`security definer`, `authenticated`): `my_role()`, `create_order()`, `stop_order()`, `dispense_order()`, `record_dose()`.
  - Trigger: `orders_stale` marks `draft`/`approved` instructions `stale` on order insert/stop/content change (not dispensing).
  - Storage: private bucket `bedside-audio` (signed URLs only).
  - Realtime publication: `medication_orders`, `dose_events`, `clinical_notes`, `bedside_instructions`, `questions`.
- `supabase/migrations/0002_day4_gaps.sql`:
  - **Fixed:** Added `bedside_links.created_at`, `questions.{link_token_hash,language,reply_back_translation,replied_at}`, and `stop_order()` status + `if not found` guard.
- **Still open for next migration (ask user before creating):**
  - `create_order()`: check `patients.status = 'admitted'`, guard against 0 `dose_events` for late 1-day `OD` orders.
  - Partial unique index on `bedside_instructions(patient_id, language) where status = 'approved'`.
  - RPCs/RLS for `bedside_instructions` and `questions` writes (remove `admin.ts` usage in staff routes).
  - Hot-query indexes (`AUDIT_ISSUES.md` #22).
  - Atomic rate-limit table/RPC for `/api/b/[token]/ask` (`AUDIT_ISSUES.md` #6).
  - Optional `update_order()` RPC and `bedside_links.created_by`.

---

## 5. Seeded Demo Data (invented only)

- Staff: `doctor@sanjeevani.demo`, `nurse@sanjeevani.demo`, `dispensary@sanjeevani.demo`.
- Patients (`status = 'admitted'`):
  - Bed 101: Asha Devi (`SJ-DEMO-101`, `hi-IN`)
  - Bed 102: Karthik Subramanian (`SJ-DEMO-102`, `ta-IN`, allergy: `Penicillin`)
  - Bed 103: Sujit Banerjee (`SJ-DEMO-103`, `bn-IN`)
  - Bed 104: Lakshmi Reddy (`SJ-DEMO-104`, `te-IN`)
  - Bed 105: Mahesh Verma (`SJ-DEMO-105`, `hi-IN`)

---

## 6. Progress & Day 5 Launch Checklist

- [x] **Day 1 (Dec 25):** Foundation, auth, RLS, seed, Sarvam smoke, Hindi audio, Vercel deploy (`https://sanjeevani-rust.vercel.app`)
- [x] **Day 2:** `create_order`, allergy/duplicate warnings, dispensary handover, nurse dose recording, Realtime sync
- [x] **Day 3:** Voice dictation, `sarvam-105b` extraction, 11 fixed templates, safety gate, `sarvam-translate:v1` back-translation, Bulbul TTS SHA-256 cache, publish flow
- [x] **Day 4:** QR links (`/b/[token]`), family questions & danger-word escalation, nurse replies + preview safety, vitals/clinical notes
- [ ] **Audit fixes:** Resolve `AUDIT_ISSUES.md` Must Fix (#1–#18), especially safety gate (#1–4), stale draft publish (#5), `/ask` rate limit & Zod (#6–7), and `cn`/token cleanup (#15)
- [ ] **Day 5 QA & Launch (Issue #1, #8, #27):**
  - Disable Vercel Deployment Protection before judge sharing
  - Live 2-device Realtime sync & Bed 102 allergy warning QA (Issue #1)
  - Live phone QR scan, audio playback, and family ask QA
  - Native-speaker check for 10 Indic templates (`docs/TEMPLATE_REVIEW.md`)
  - Fix `public/site.webmanifest` name & add security headers in `next.config.ts`
  - Sync `README.md` roadmap, `docs/SPEC.md` API table, and `docs/TASKS.md` test count
  - Record demo video and submit before 12 AM IST, Dec 30, 2026
