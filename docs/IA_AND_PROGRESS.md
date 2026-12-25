# Sanjeevani — Information Architecture & Day 1 Progress

Last updated: Dec 25, 2026 (Sarvam Year-End Hackathon; submissions close 12 AM IST, Dec 30, 2026).

## Rename note
- App display name and `package.json` name updated from `SyncCare` to **Sanjeevani**.
- Repo directory (`SyncCare`) and Supabase project name (`sync-care`, ref `cdrsytsulelyyolnmbat`, region `ap-south-1`) remain unchanged to avoid breaking paths or linked config.
- Reference blueprint file `SyncCare winning blueprint and system workflow.md` kept under its original filename.

## Information architecture (routes & access)
| Route | Access | Purpose | Current state (Day 1) |
| --- | --- | --- | --- |
| `/` | Public | Redirects to `/login` or signed-in role workspace | Done |
| `/login` | Public | Email + password sign-in, redirects by `my_role()` | Done |
| `/doctor` | `doctor` only | Bed list, Day 1 Hindi audio check (signed URL); Day 2–3 order/voice/safety gate/QR | Shell + beds + audio check done |
| `/dispensary` | `dispensary` only | Pending orders queue; Day 2 search + `dispense_order()` | Shell + queue read done |
| `/nurse` | `nurse` only | Ward grid; Day 2–4 doses (`record_dose()`), vitals, handoff, questions inbox | Shell + beds done |
| `/b/[token]` | Public (no login) | Family bedside guide (no diagnosis, full name, or UHID) | Placeholder only |

## Code layout
- `proxy.ts`: Next.js 16 Node.js request proxy (replaces `middleware.ts`). Refreshes Supabase SSR cookies, enforces role-based route redirects, preserves `/b/[token]` public.
- `lib/constants.ts`: `APP_NAME = "Sanjeevani"`, `PROTOTYPE_NOTICE`, roles, 11 supported languages, bucket/path constants.
- `lib/env.ts`: Zod validation (`getPublicEnv()`, `getServerEnv()`, `isDemoMode()`).
- `lib/auth.ts`: Pure role helpers (`isUserRole`, `roleHomePath`, `requiredRoleForPath`, `canRoleAccessPath`, `resolvePostLoginRedirect`).
- `lib/supabase/client.ts`: Browser client (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
- `lib/supabase/server.ts`: Cookie SSR client (`auth.uid()` context for SQL RPCs) + `getStaffSession()`.
- `lib/supabase/admin.ts`: `server-only` secret-key client (`SUPABASE_SECRET_KEY`). Strictly for `bedside_links`, `/b/[token]`, `bedside-audio` signed URLs, and admin scripts.
- `lib/utils.ts`: `cn()` helper.
- `components/ui/`: `badge.tsx`, `button.tsx`, `card.tsx`, `input.tsx`, `label.tsx` (Tailwind v4 + `cva`, calm teal clinical palette `#0F6E6E` / `#F7F9F8` / `#102A2E`).
- `components/`: `prototype-banner.tsx`, `staff-shell.tsx`, `sign-out-button.tsx`.
- `scripts/seed.ts`: Idempotent seed using `SUPABASE_SECRET_KEY` (Node 24 `process.loadEnvFile(".env.local")`).
- `scripts/smoke.ts`: Credit-light live check of Sarvam TTS, Storage upload, STT, Translate, `sarvam-105b`, and `sarvam-105b-conversations`.
- `tests/role-check.test.ts`: Unit tests for role guards and redirects (`node --import tsx --test`).

## Data & storage architecture (`supabase/migrations/0001_init.sql`)
- Tables (all RLS enabled): `staff_profiles`, `patients`, `medication_orders`, `dose_events`, `clinical_notes`, `bedside_instructions`, `bedside_links` (no RLS policies, server only), `questions`.
- RPCs (`security definer`, granted to `authenticated` only): `my_role()`, `create_order()`, `stop_order()`, `dispense_order()`, `record_dose()`.
- Trigger: `orders_stale` marks `bedside_instructions` (`draft`/`approved`) as `stale` on order insert/stop/content change (not dispensing).
- Storage: private bucket `bedside-audio`; Day 1 smoke audio stored at `smoke/day1-hi.wav` and served via 10-minute signed URL.
- Realtime publication enabled for: `medication_orders`, `dose_events`, `clinical_notes`, `bedside_instructions`, `questions`.

## Seeded demo data (invented only)
- Staff accounts (default demo password if `SEED_PASSWORD` unset):
  - `doctor@sanjeevani.demo` (`doctor` — Dr. Meera Kulkarni)
  - `nurse@sanjeevani.demo` (`nurse` — Sister Ananya Nair)
  - `dispensary@sanjeevani.demo` (`dispensary` — Rohan Deshmukh)
- Patients (`status = 'admitted'`):
  - Bed 101: Asha Devi (`SJ-DEMO-101`, `hi-IN`)
  - Bed 102: Karthik Subramanian (`SJ-DEMO-102`, `ta-IN`, allergy: `Penicillin`)
  - Bed 103: Sujit Banerjee (`SJ-DEMO-103`, `bn-IN`)
  - Bed 104: Lakshmi Reddy (`SJ-DEMO-104`, `te-IN`)
  - Bed 105: Mahesh Verma (`SJ-DEMO-105`, `hi-IN`)

## Day 1 verification results (Dec 25, 2026)
- `supabase db push --remote --yes`: `0001_init.sql` applied to `cdrsytsulelyyolnmbat`.
- `npm run seed` (run twice): idempotent, 3 staff + 5 patients.
- `npm run smoke` (`sarvamai@1.1.25`):
  - `bulbul:v4-flash` (`hi-IN`, `pace: 0.85`, `wav`): PASS (`1564ms`, `372366` bytes).
  - Storage upload `bedside-audio/smoke/day1-hi.wav`: PASS (`355ms`).
  - `saaras:v4` (`codemix`, `hi-IN`, `keyterms`): PASS (`404ms`).
  - `mayura:v1` (`en-IN` -> `hi-IN`, `modern-colloquial`, `international`): PASS (`781ms`).
  - `sarvam-105b` (`completionsV2`, `json_schema`, `reasoning_effort: null`, `temperature: 0.6`): PASS (`400ms`).
  - `sarvam-105b-conversations` (`completionsV2`, `json_schema`): PASS (`172ms`).
- `npm run typecheck`: PASS.
- `npm run lint`: PASS.
- `npm test`: PASS (`4/4` tests).
- `npm run build`: PASS (`next@16.5.3` Turbopack, `ƒ Proxy (Middleware)` active).
- Browser E2E on `http://localhost:3000`:
  - `/` -> `/login` redirect, brand & prototype banner: PASS.
  - All 3 staff logins redirect to own workspace; cross-role URLs redirect back: PASS.
  - `/doctor` displays 5 beds, Bed 102 `Allergy: Penicillin`, Hindi `<audio>` loads (`HTTP 206`, `0:08`) and plays: PASS.
  - `/b/demo-check` placeholder: PASS.
  - Console errors: 0. HTTP 4xx/5xx errors: 0.

## Known audit gaps & risks (to handle in Days 2–4)
- **Mayura 1,000-char limit**: chunk scripts by line before back-translation in safety gate.
- **`mayura:v1` `modern-colloquial` mixing**: smoke output kept English words (`Warm water`, `Doses skip`); compare `formal` vs `modern-colloquial` on Day 3.
- **`sarvam-105b` extraction prompt**: minimal smoke prompt returned all-null fields; sharpen prompt + examples on Day 3.
- **Mobile audio format**: accept `audio/mp4` / `m4a` (iOS Safari) in addition to `webm`.
- **Schema gaps in `0001_init.sql`** (add new migration only with user approval):
  - `bedside_links` has no `created_at` / link ID on `questions` for per-link 10/hr rate limiting.
  - `questions` has no `reply_back_translation`, `language`, or `replied_at`.
  - `stop_order()` lacks status guard / `if not found`.
  - `create_order()` does not check `status = 'admitted'` or validate `HH:MM` format; 1-day `OD 08:00` created after 08:00 IST produces 0 `dose_events`.
  - No `update_order()` RPC exists.

## Remaining work
- **Day 1 deployed**: `https://sanjeevani-rust.vercel.app` (Vercel project `jaggu762s-projects/sanjeevani`, all 6 env vars configured in `production`). Note: Deployment Protection (`vercel_authentication`) is currently enabled on the Vercel project — disable it in Vercel Project Settings before sharing with judges. `NEXT_PUBLIC_APP_URL` updated to `https://sanjeevani-rust.vercel.app` (takes effect on next deploy).
- **Repo hygiene**: `.agents/`, `skills-lock.json`, `scripts/install-skills.sh`, and `docs/brand/` added to `.gitignore`; `.agents/` and `scripts/install-skills.sh` untracked from git index (kept locally). `README.md` and `DESIGN.md` added.
- **Day 2 (Dec 26)**: `create_order` form + server allergy/duplicate warning, dispensary search + `dispense_order`, nurse due-dose checklist + overdue calculation + `record_dose`, Supabase Realtime sync across two devices.
- **Day 3 (Dec 27)**: mic recorder, `/api/sarvam/transcribe`, `/api/orders/extract`, confirm flow, fixed `lib/templates/{lang}.ts`, safety gate (chunked back-translation, digit/word normalization, drug name & negation checks), TTS caching by SHA-256, `/api/instructions/{draft,publish}`, demo tamper button, unit tests.
- **Day 4 (Dec 28)**: QR generation (`bedside_links`), `/b/[token]`, `/api/b/[token]/ask` (danger words + triage), `/api/questions/[id]/reply` + back-translation, nurse inbox, vitals/handoff note.
- **Day 5 (Dec 29)**: freeze by noon, mobile + desktop QA, README, demo video, submit by evening.
