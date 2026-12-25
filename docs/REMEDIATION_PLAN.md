# Sanjeevani — Phase-Wise Remediation & Module Migration Plan

Last updated: Dec 25, 2026
Sources: [`docs/AUDIT_ISSUES.md`](AUDIT_ISSUES.md), [`docs/MODULE_MIGRATION_PLAN.md`](MODULE_MIGRATION_PLAN.md), [`docs/IA_AND_PROGRESS.md`](IA_AND_PROGRESS.md).

## Approved Dependencies & Removals
- **Uninstall:** `cn` (duplicate of `@/lib/utils`)
- **Install:** `sonner`, `react-hook-form`, `@hookform/resolvers`, `swr`
- **Reuse already installed:** `radix-ui` (`Tabs`, `Select`, `AlertDialog`, `Dialog`/`Popover`, `Slot`), `lucide-react`, `class-variance-authority`, `zod`, `qrcode.react`
- **Keep stdlib (do NOT install):** `Intl.DateTimeFormat` (with `hourCycle: "h23"`), `withSarvamRetry`, plain TS `lib/templates/*`, `node:crypto`

## Safety & Workflow Rules
- Work on branches from `main` (never push feature work directly to `main`).
- Stage explicit file paths only (`AGENTS.md` has unrelated local edit unless committed separately).
- Every phase ends with: `npm run typecheck && npm run lint && npm test && npm run build`.
- **DB Migration Gate (Phase 2):** Creating `supabase/migrations/0003_audit_hardening.sql` and pushing via `npx supabase db push --remote --yes` changes the remote schema — confirm with the user before applying remotely.

---

## Phase 0 — Dependency Cleanup, Tokens & Shared Foundation
**Goal:** Remove `cn`, install approved packages, fix Tailwind v4 tokens, create shared zero-behavior-change helpers.
**Audit IDs:** #15, #29 (partial), Module Plan §1 & §3.

| Stream | Owner | Files | Work |
|---|---|---|---|
| **0A (deps & config)** | Main agent | `package.json`, `app/globals.css`, `app/layout.tsx`, `public/site.webmanifest`, `next.config.ts` | Uninstall `cn`; install `sonner`, `react-hook-form`, `@hookform/resolvers`, `swr`; add missing semantic shadcn tokens to `globals.css`; mount `<Toaster />` in `app/layout.tsx`; fix `site.webmanifest` (`name: "Sanjeevani"`, `short_name`, `start_url`, `#EEF2F6`); add `poweredByHeader: false` + security headers in `next.config.ts` |
| **0B (UI primitives)** | Agent 1 | `components/ui/{alert,checkbox,separator,textarea,card,input,label}.tsx` | Switch `"cn"` imports to `@/lib/utils`; replace old teal hexes (`#DCE5E4`, `#0F6E6E`, `#102A2E`, `#4A6467`) with `DESIGN.md` navy/blue tokens |
| **0C (backend helpers)** | Agent 2 | `lib/api.ts`, `lib/constants.ts`, `lib/sarvam/tts-cache.ts`, `lib/bedside.ts`, `lib/env.ts` | Add `requireStaffRole`, `parseJsonBody`, `parseUuidParam`; move `isSupportedLanguage` to `lib/constants.ts`; add `getOrCreateTtsSignedUrl` (drop redundant `storage.list`); add `resolveActiveBedsideLink`; cache `getServerEnv()` |

**Exit check:** `typecheck`, `lint`, `test`, `build` green; zero imports of `"cn"`; zero legacy teal hexes in `components/ui/*`.

---

## Phase 1 — Critical Safety Gate, Domain & Voice Fixes (Parallel)
**Goal:** Close patient-safety bugs in `lib/safety-gate.ts`, fix domain helpers, and stop stale/corrupt client submissions.
**Audit IDs:** #1, #2, #3, #4, #5, #14, #17, #18, #28.

| Stream | Owner | Files | Work |
|---|---|---|---|
| **1A (safety gate & domain)** | Agent 1 (`dose-safety-gate` skill) | `lib/safety-gate.ts`, `lib/orders.ts`, `lib/bedside.ts`, `lib/instructions.ts`, `lib/family-guides.ts`, `lib/sarvam/client.ts`, `tests/*.test.ts` | Fail `ok` on dropped negations + expand `NEGATION_PATTERN`; pair `(number, unit)` per line & check `AM`/`PM` drift; handle `1,000`, `1/2`, compound words (`twenty five`, `one thousand`); word-boundary drug match; `hourCycle: "h23"` & module-scope `Intl.DateTimeFormat`; danger-word synonyms; `id` tie-break in `draftSourceMatchesActiveOrders`; surface DB error + parallel signed URLs in `loadFamilyGuides`; retry `502`/`504`/network errors with jitter; add tests for every fix |
| **1B (audio hook & stale draft)** | Agent 2 | `components/use-audio-recorder.ts`, `components/voice-order-dictation.tsx`, `components/family-bedside-view.tsx`, `components/instruction-builder.tsx` | Extract shared `use-audio-recorder.ts` (`clearTimeout`, cancel on unmount, `blob.size === 0` guard, double-tap guard); remove stop side effect from `setElapsedSeconds` updater; add `.catch()` on `el.play()`; clear `draft`/`publishedAt` when `language`, `translationMode`, or `adviceEn` changes in `InstructionBuilder` |

**Exit check:** All new safety-gate regression tests fail before fix and pass after; `typecheck`, `lint`, `test`, `build` green.

---

## Phase 2 — Database Migration & Backend API Hardening
**Goal:** Fix schema concurrency/integrity gaps, satisfy `AGENTS.md` Rule 9, and harden all 14 API routes.
**Audit IDs:** #6, #7, #8, #9, #10, #11, #12, #13, #22, #23, #27.
**Gate:** Ask user before applying `supabase/migrations/0003_audit_hardening.sql` to remote Supabase.

| Stream | Owner | Files | Work |
|---|---|---|---|
| **2A (SQL migration)** | Main agent | `supabase/migrations/0003_audit_hardening.sql` | Add partial unique index `bedside_instructions(patient_id, language) where status = 'approved'`; add 6 hot-query indexes (`medication_orders`, `dose_events`, `bedside_links`, `questions`, `clinical_notes`); enforce `patients.status = 'admitted'` + non-zero `dose_events` guard in `create_order()`; add `publish_instruction`, `save_instruction_draft`, `reply_question` RPCs (Rule 9); add atomic `bedside_ask_rate_limit` table/RPC |
| **2B (API route migration)** | Agent 1 (after 2A schema written) | `app/api/**` | Adopt `lib/api.ts`, `getOrCreateTtsSignedUrl`, `resolveActiveBedsideLink`; use Zod object schema on `POST /api/b/[token]/ask` (fix null-JSON 500) + return `language`; use atomic ask rate limit; restrict `/api/sarvam/transcribe` to `doctor \| nurse`; validate UUID on `/api/questions/[id]/reply`; check `admitted` across routes; sanitize 500 errors (no raw Postgres strings); switch `draft`/`publish`/`reply` to `server.ts` RPCs |

**Exit check:** Migration applied cleanly on remote Supabase (after user OK); `typecheck`, `lint`, `test`, `build` green; `curl` smoke check on invalid JSON `null`, non-UUID reply ID, and `dispensary` transcribe rejection (403).

---

## Phase 3 — UI/UX Module Migration, Accessibility & Performance (Parallel)
**Goal:** Replace hand-rolled UI patterns with `radix-ui` / `sonner` / `react-hook-form` / `swr`, fix Realtime & query waterfalls.
**Audit IDs:** #16, #19, #20, #21, #24, #25, #26.

| Stream | Owner | Files | Work |
|---|---|---|---|
| **3A (Doctor & Dispensary)** | Agent 1 | `components/doctor-workspace.tsx`, `components/dispensary-workspace.tsx`, `components/qr-bedside-panel.tsx`, `app/doctor/page.tsx` | Wrap "Stop order" & "Revoke links" in Radix `AlertDialog`; use Radix `Select` for language/route/mode; migrate order form to `react-hook-form` + `zodResolver`; `<Button asChild>` for QR open link; reuse `formatDateTimeIST`; wrap dispensary collector input in `<form>`; `sonner` toasts for errors/copy; bound `medication_orders` query |
| **3B (Nurse & Login)** | Agent 2 | `components/nurse-workspace.tsx`, `components/nurse-clinical-notes.tsx`, `components/nurse-questions-inbox.tsx`, `components/use-realtime-refresh.ts`, `components/sign-out-button.tsx`, `components/login-form.tsx`, `app/nurse/page.tsx`, `app/login/page.tsx` | Merge `/nurse` into one `useRealtimeRefresh` channel + `CHANNEL_ERROR` state; isolate 30s clock tick; migrate vitals form to `react-hook-form` + `zodResolver`; add `<Label>`/`aria-label` on reply textarea & `aria-pressed` on bed buttons; toast on sign-out error; split `LoginForm` so `/login` is a Server Component; bound `dose_events` query |
| **3C (Family Guide)** | Agent 3 | `components/family-bedside-view.tsx`, `app/b/[token]/page.tsx` | Replace custom `role="tablist"` with Radix `Tabs`; replace manual `setInterval` polling with `swr` (`refreshInterval: 5000`, `refreshWhenHidden: false`, immediate `mutate()` after `ask`); wrap typed question input in `<form>`; use `APP_NAME` constant |

**Exit check:** `typecheck`, `lint`, `test`, `build` green; zero hand-rolled `role="tablist"` or unconfirmed Stop/Revoke buttons; `/login` static shell server-rendered.

---

## Phase 4 — Template Consolidation, Docs Sync & Live QA
**Goal:** Eliminate remaining template/doc drift and run final Day 5 verification.
**Audit IDs:** #28 (templates), docs drift, Issue #1 / #8 / #27.

| Stream | Owner | Files | Work |
|---|---|---|---|
| **4A (templates & scripts)** | Agent 1 | `lib/templates/*`, `lib/orders.ts`, `scripts/smoke.ts`, `tests/templates.test.ts` | Collapse 11 template files into single config map + shared `renderDoseLine`; add singular `day` & missing "o'clock" words (`bn`, `ml`, `od`, `ta`); reuse `foodLabel` & JSON schemas in `scripts/smoke.ts`; add tests for unknown route fallback & multi-order schedule |
| **4B (docs & manifest)** | Agent 2 | `README.md`, `docs/SPEC.md`, `docs/TASKS.md`, `docs/SARVAM.md`, `docs/TEMPLATE_REVIEW.md`, `docs/IA_AND_PROGRESS.md` | Sync API table (14 routes), test count, brand badge (`#0F3D6E`), `sarvam-translate:v1` back-translation note, completed roadmap checkboxes, and link `TEMPLATE_REVIEW.md` |
| **4C (live QA & browser test)** | Main agent + browser subagent | Vercel & local app | Full Playwright/browser pass across `/login`, `/doctor`, `/dispensary`, `/nurse`, `/b/[token]` (mobile 390px + tablet/desktop); verify Realtime sync, Bed 102 allergy warning, QR scan/ask/reply, zero console/HTTP errors |

**Exit check:** `typecheck`, `lint`, `test`, `build` green; browser QA clean; open PR(s) referencing relevant GitHub issues.
