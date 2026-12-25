# Sanjeevani — Full Codebase Audit & Issue Report

Date: Dec 25, 2026 (baseline: `typecheck` PASS, `lint` PASS, `test` 52/52 PASS, `modern-web-guidance legacy-scan` 0 findings across 49 files / 52 rules).

What this repo does:
Sanjeevani is a hospital ward medication safety app built with Next.js 16, Supabase (Postgres/Auth/Realtime/Storage), and Sarvam AI. Doctors dictate and confirm orders, dispensary hands them over, nurses record doses and reply to questions, and families scan a public QR guide (`/b/[token]`) to hear approved instructions in their language. Assumed load: hackathon demo and single-ward pilot (5–30 beds, 3–15 concurrent staff, 1–20 family phones).

---

## Must Fix (bugs, security, safety gate, data loss)

1. **Safety gate ignores dropped negations** (`lib/safety-gate.ts:154-172`)
   - **What this is:** Runs after back-translation to block unsafe bedside text before TTS and publishing.
   - **Problem:** It computes `negationsInSource` and `negationsInBackTranslation` but never checks them in `ok`. `"Do not skip doses."` back-translated as `"Skip doses."` returns `ok: true`.
   - **Fix:** Fail `ok` when source contains a negation that disappears from back-translation, and extend `NEGATION_PATTERN` (`lib/safety-gate.ts:140`) with `cannot`, `can't`, `won't`, `shouldn't`, `mustn't`, `doesn't`, `isn't`, `without`.
   - **If we skip it:** Inverted medication advice can pass the safety gate and be published to families.

2. **Safety gate multiset misses drug-dose swaps, unit swaps, and AM/PM flips** (`lib/safety-gate.ts:86-123, 154-172`)
   - **What this is:** `compareNumberMultisets` checks whether the same numbers appear in English source and back-translation.
   - **Problem:** It compares an unordered bag of numbers with no link to drug name, unit, or meridiem. Swapping `"Paracetamol 500 mg" + "Cetirizine 10 mg"` to `"Paracetamol 10 mg" + "Cetirizine 500 mg"`, changing `500 mg` to `500 g`, or flipping `08:00` to `08:00 PM` all pass.
   - **Fix:** Match `(number, unit)` pairs per line/sentence and reject `AM`/`PM` drift against 24-hour confirmed times.
   - **If we skip it:** Dangerous dose swaps or unit changes can pass unchecked.

3. **Safety gate breaks on commas, fractions, and compound number words** (`lib/safety-gate.ts:62-90`)
   - **What this is:** Extracts numbers from text before comparing them.
   - **Problem:** `/\d+(?:\.\d+)?/g` splits `"1,000"` into `["1", "000"]`. `normalizeNumberWords` skips `"one thousand"` and `"twenty five"`. `"1/2 tablet"` becomes `["1", "2"]`.
   - **Fix:** Strip thousands separators before matching, combine compound words (`twenty five` -> `25`, `one thousand` -> `1000`), and normalize simple fractions (`1/2` -> `0.5`).
   - **If we skip it:** Valid orders like `1000 mg` trigger false safety blocks.

4. **Naive substring match for drug names** (`lib/safety-gate.ts:125-138`)
   - **What this is:** `findMissingDrugNames` verifies every ordered drug appears in the back-translation.
   - **Problem:** `haystack.includes(name.toLowerCase())` ignores word boundaries. `"Penicillin"` matches `"Penicillin G"`, and extra unprescribed drug names are never flagged.
   - **Fix:** Match with word boundaries (`\b...\b`, regex-escaped) and verify no extra capitalized drug terms appear inside fixed schedule lines.
   - **If we skip it:** Wrong or modified drug names can slip past the check.

5. **Stale instruction draft can be published under wrong language/mode** (`components/instruction-builder.tsx:66-70, 131-189, 336`)
   - **What this is:** Lets doctor select language, translation mode, and English advice, generate a draft, and publish it.
   - **Problem:** Changing `language`, `translationMode`, or `adviceEn` after drafting leaves the old `draft` and active "Approve & publish to family guide" button visible. Doctor can switch Hindi to Tamil and accidentally publish the Hindi draft.
   - **Fix:** Clear `draft` and `publishedAt` (or mark dirty and disable publish) whenever `language`, `translationMode`, or `adviceEn` changes.
   - **If we skip it:** Families receive a guide generated for a different language or outdated advice.

6. **Unbounded Sarvam spend & rate-limit bypass on `POST /api/b/[token]/ask`** (`app/api/b/[token]/ask/route.ts:59-72, 225-229`)
   - **What this is:** Public QR endpoint that runs STT, triage LLM, and TTS for family questions.
   - **Problem:** The 10/hour cap counts inserted rows in `questions`. Triage-answered requests return early without inserting a row, so spam loops can call Sarvam STT + LLM + TTS forever. Concurrent requests also race past the check.
   - **Fix:** Log every ask/triage attempt or add an atomic Postgres rate-limit table/RPC keyed by `link_token_hash` (with sliding 1-hour window).
   - **If we skip it:** One valid QR token can drain Sarvam API credits.

7. **Null JSON body crashes `POST /api/b/[token]/ask` with HTTP 500** (`app/api/b/[token]/ask/route.ts:122-133`)
   - **What this is:** Parses JSON body for text questions from the family phone page.
   - **Problem:** Casts `await request.json()` directly without Zod. JSON literal `null` passes `try/catch` and throws `TypeError` on `body.language`. `familyAskLanguageSchema` (`lib/bedside.ts:132`) is unused.
   - **Fix:** Validate with a Zod object schema (`{ text: z.string().trim().min(1), language: familyAskLanguageSchema.optional() }`) and return 400 on failure.
   - **If we skip it:** Malformed requests cause 500 errors instead of clean 400s.

8. **Concurrent publish race can leave two `approved` guides** (`app/api/instructions/publish/route.ts:86-110`, `supabase/migrations/0001_init.sql:57-73`)
   - **What this is:** Supersedes previous approved instruction and marks the new draft `approved`.
   - **Problem:** No partial unique index exists on `bedside_instructions(patient_id, language) where status = 'approved'`. Two simultaneous publish requests can both supersede first and then both insert `approved`.
   - **Fix:** Add partial unique index in a new migration (ask user before schema change) and wrap supersede + approve in one SQL RPC (`publish_instruction`).
   - **If we skip it:** Two conflicting approved guides can exist for one patient and language.

9. **Missing `patients.status = 'admitted'` checks across APIs, `/b/[token]`, and `create_order`** (`app/api/bedside-links/route.ts:39-60`, `app/api/instructions/draft/route.ts:68-74`, `app/api/sarvam/transcribe/route.ts:71-78`, `app/b/[token]/page.tsx:48-72`, `supabase/migrations/0001_init.sql:102-119`)
   - **What this is:** Controls which patients can receive orders, QR links, drafts, dictation, and public family guide access.
   - **Problem:** None of these verify `patients.status = 'admitted'`. Discharged patients can still get new orders, active QR codes, and open family links.
   - **Fix:** Check `status === 'admitted'` in API routes, `resolveActiveBedsideLink`, and `create_order()` (new migration).
   - **If we skip it:** Discharged patients remain writable and reachable via old QR links.

10. **AGENTS.md Rule 9 gap: `admin.ts` used for staff DB mutations** (`app/api/instructions/draft/route.ts:144,189-214`, `app/api/instructions/publish/route.ts:37-110`, `app/api/questions/[id]/reply/route.ts:56-75,159-169`)
    - **What this is:** Staff-initiated writes to `bedside_instructions` and `questions`.
    - **Problem:** Routes use `createSupabaseAdminClient()` because `0001_init.sql:177-186` lacks staff write policies/RPCs. This bypasses RLS for staff actions.
    - **Fix:** Add scoped RLS policies or `security definer` RPCs (`save_instruction_draft`, `publish_instruction`, `reply_question`) and call them via `lib/supabase/server.ts`.
    - **If we skip it:** A route bug has full service-role blast radius instead of caller-role RLS.

11. **`dispensary` role can call `POST /api/sarvam/transcribe`** (`app/api/sarvam/transcribe/route.ts:16-20`)
    - **What this is:** Speech-to-text endpoint for clinical dictation.
    - **Problem:** Only checks `getStaffSession()`, not role. `dispensary` users can burn STT credits even though only doctors and nurses dictate.
    - **Fix:** Require `role === 'doctor' || role === 'nurse'` via shared `requireStaffRole(["doctor", "nurse"])`.
    - **If we skip it:** Unintended role access to Sarvam STT.

12. **Missing UUID validation on `POST /api/questions/[id]/reply`** (`app/api/questions/[id]/reply/route.ts:39, 56-60`)
    - **What this is:** Nurse/doctor endpoint to reply to a family question.
    - **Problem:** `id` is not validated with `z.uuid()` before querying Postgres. Non-UUID IDs trigger a cast error and return 404 instead of 400.
    - **Fix:** Validate `id` with shared `parseUuidParam(id)` and return 400 on invalid input.
    - **If we skip it:** Bad URLs produce noisy Postgres errors.

13. **Zero `dose_events` silently created for late 1-day orders** (`supabase/migrations/0001_init.sql:112-117`)
    - **What this is:** `create_order()` inserts upcoming `dose_events` where scheduled IST timestamp `>= now()`.
    - **Problem:** A 1-day `OD` (`08:00`) order placed after `08:00` IST creates an active order with 0 dose events.
    - **Fix:** In a new migration (after approval), reject or shift/warn when generated `dose_events` count is 0.
    - **If we skip it:** Doctor thinks a medicine is scheduled, but nurses never see a dose to give.

14. **Family voice recorder timer, unmount, empty-blob, and playback bugs** (`components/family-bedside-view.tsx:137-143, 154, 207-246`)
    - **What this is:** Records spoken family questions and plays bedside audio.
    - **Problem:** Creates timer with `setTimeout` (line 240) but clears with `clearInterval` (lines 142, 219). Unmount stops tracks without cancelling `recorderRef`, so `onstop` still fires `submitAskPayload`. Missing `blob.size === 0` guard and uncaught `el.play()`.
    - **Fix:** Extract shared `components/use-audio-recorder.ts` hook with proper `clearTimeout`, `cancelled` ref on unmount, empty-blob check, and `.catch()` around `el.play()`.
    - **If we skip it:** Navigating away or tapping twice sends empty/unwanted questions or freezes the play button.

15. **Broken `cn` dependency & undefined Tailwind v4 tokens in 4 shadcn primitives** (`package.json:18`, `components/ui/{alert,checkbox,separator,textarea}.tsx`, `components/ui/{card,input,label}.tsx`)
    - **What this is:** Shared UI primitives.
    - **Problem:** `alert`, `checkbox`, `separator`, and `textarea` import `{ cn } from "cn"` (separate npm package) and reference undefined CSS vars (`bg-card`, `border-input`, `ring-ring/50`, `bg-primary`, `text-muted-foreground`). `card`, `input`, `label` still hardcode old teal hexes (`#DCE5E4`, `#0F6E6E`, `#102A2E`, `#4A6467`).
    - **Fix:** Import `@/lib/utils`, remove `"cn"` from `package.json`, define semantic shadcn tokens in `app/globals.css`, and replace old teal hexes with `DESIGN.md` navy/blue tokens.
    - **If we skip it:** Styles silently drop on alerts/checkboxes/textareas and old teal leaks through.

16. **Irreversible actions lack confirmation dialogs** (`components/doctor-workspace.tsx:251-271,659-670`, `components/qr-bedside-panel.tsx:101-110`)
    - **What this is:** "Stop order" and "Revoke links" buttons.
    - **Problem:** One accidental tap stops active medication doses or invalidates all printed bedside QR codes.
    - **Fix:** Wrap both in Radix `AlertDialog` (`radix-ui` already installed).
    - **If we skip it:** Accidental mis-tap breaks active ward schedules or family access.

17. **`loadFamilyGuides` swallows DB errors and signs URLs sequentially** (`lib/family-guides.ts:24-61`)
    - **What this is:** Loads approved bedside guides and creates signed audio URLs for `/b/[token]`.
    - **Problem:** Ignores the Postgres `error` field and returns `[]` silently on transient errors. Calls `createSignedUrl` sequentially in a `for` loop on every load and 5s poll.
    - **Fix:** Throw/return explicit error state on DB failure and sign audio URLs in parallel (`createSignedUrls` or `Promise.all`).
    - **If we skip it:** Transient DB blips look like "No approved guide yet" and slow down `/b/[token]`.

18. **Side effect inside React state updater** (`components/voice-order-dictation.tsx:194-200`)
    - **What this is:** Auto-stops dictation when elapsed time hits max duration.
    - **Problem:** Calls `recorderRef.current?.stop()` inside `setElapsedSeconds(prev => ...)`. React 19 Strict Mode runs updaters twice in dev.
    - **Fix:** Move stop check to the `setInterval` callback or a `useEffect`.
    - **If we skip it:** Double-stop glitches in dev and fragile state logic.

---

## Should Fix (performance, reliability, accessibility, duplication, tests)

19. **Duplicate Realtime channels & unfiltered full-page refreshes** (`app/nurse/page.tsx:101-106`, `components/use-realtime-refresh.ts:14-48`)
    - **Problem:** `/nurse` opens 2 separate WebSocket channels (`NurseWorkspace` + `NurseQuestionsInbox`). Unfiltered `event: "*"` runs `router.refresh()` on every mutation across the whole ward. `CHANNEL_ERROR`/`TIMED_OUT` shows "Connecting sync..." forever.
    - **Fix:** One `useRealtimeRefresh` per page subscribed to all needed tables, with explicit error/reconnecting UI state.

20. **Unbounded Server Component queries** (`app/doctor/page.tsx:46-51`, `app/nurse/page.tsx:26-31`)
    - **Problem:** Fetches every row in `medication_orders` and every non-cancelled `dose_events` with no limit or date window.
    - **Fix:** Filter by active status / admitted patients / recent window (e.g., last 7 days for history).

21. **Family polling ignores tab visibility & lacks immediate post-ask refresh** (`components/family-bedside-view.tsx:112-135, 188-193`)
    - **Problem:** Polls `/api/b/[token]/replies` every 5s even when tab is hidden, with no `AbortController` or backoff. Newly escalated questions wait up to 5s to appear.
    - **Fix:** Trigger immediate fetch after `ask`, pause when `document.visibilityState === "hidden"`, abort on unmount (or switch to `swr`).

22. **Missing DB indexes for hot queries** (`supabase/migrations/0001_init.sql`, `0002_day4_gaps.sql`)
    - **Missing:** `medication_orders(patient_id, status)`, `dose_events(order_id, status)`, unique partial `bedside_instructions(patient_id, language) where status = 'approved'`, `bedside_links(patient_id) where revoked_at is null`, `questions(patient_id, status, created_at desc)`, `clinical_notes(patient_id, created_at desc)`.
    - **Fix:** Add in next migration (ask user first).

23. **Raw Postgres error messages leaked in HTTP 500 responses** (`app/api/bedside-links/route.ts:65`, `revoke/route.ts:41`, `clinical-notes/route.ts:67`, `instructions/draft/route.ts:77,223`, `instructions/publish/route.ts:61,94,113`, `orders/route.ts:55`, `questions/[id]/reply/route.ts:172`, `b/[token]/replies/route.ts:45`)
    - **Fix:** Log full error server-side; return generic message + request code to client.

24. **`/login` is entirely a Client Component** (`app/login/page.tsx:1`)
    - **Fix:** Extract `components/login-form.tsx` so static branding `<aside>` stays server-rendered.

25. **Missing keyboard/ARIA accessibility** (`components/nurse-questions-inbox.tsx:315-320`, `components/family-bedside-view.tsx:290-330,468-475`, `components/dispensary-workspace.tsx:215-225`, `components/nurse-workspace.tsx:268,355-370`)
    - **Problem:** Reply `<Textarea>` lacks label/`aria-label`; custom `role="tablist"` lacks arrow-key nav; text inputs lack `<form>` Enter submit; ward bed buttons lack `aria-pressed`/`aria-current`.
    - **Fix:** Swap custom tablist for Radix `Tabs`; add `<Label>`/`aria-label`, `<form>`, and `aria-current`.

26. **Silent error swallowing & missing rate limits** (`components/sign-out-button.tsx:18-21`, `components/qr-bedside-panel.tsx:68-74`, `/api/sarvam/transcribe`, `/api/orders/extract`, `/api/instructions/draft`, `/api/questions/[id]/reply`)
    - **Fix:** Show `sonner` toast on sign-out / clipboard failure. Add per-user throttle for staff Sarvam routes.

27. **Fallback language mismatch in `POST /api/b/[token]/ask`** (`app/api/b/[token]/ask/route.ts:182-186, 225-229`)
    - **Problem:** Falls back to `approvedList?.[0]` if requested language has no guide, without returning actual `language` in JSON.
    - **Fix:** Return `language: activeGuide.language` so the UI labels the text truthfully.

28. **Template & IST formatting consistency** (`lib/templates/*.ts`, `lib/orders.ts:132-156`, `lib/bedside.ts:55-68`)
    - **Problem:**
      - `bn-IN`, `ml-IN`, `od-IN`, `ta-IN` omit "o'clock" word after `${times}`.
      - All 10 Indic templates use plural "days" for `days === 1`.
      - `formatTimeIST` / `formatDateTimeIST` need `hourCycle: "h23"` to prevent `"24:00"` at midnight.
      - `detectDangerWords` misses `"fainted"`, `"face swelling"`, `"heavy bleeding"`, `"seizure"`.
      - `draftSourceMatchesActiveOrders` depends on `created_at` order with no `id` tie-break (`lib/instructions.ts:27-33`).
      - `isRetryableSarvamError` skips `502`/`504` and network errors (`lib/sarvam/client.ts:34-46`).

29. **Config & manifest bugs** (`public/site.webmanifest`, `next.config.ts`)
    - `public/site.webmanifest:2`: `"name": "Sanjeevani logo"` should be `"Sanjeevani"`; add `short_name` and `start_url: "/"`; align `background_color` to `#EEF2F6`.
    - `next.config.ts`: add `poweredByHeader: false` and security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`).

---

## Nice to Have

- RPC state-conflict errors return HTTP 400 instead of 409 (`orders/route.ts:86`, `dispense/route.ts:50`, `stop/route.ts:28`, `record/route.ts:48`).
- `getServerEnv()` re-parses env on every call (`lib/env.ts:30-43`).
- `POST /api/bedside-links/revoke` returns `{ ok: true }` for unknown patient (`revoke/route.ts:33-44`).
- `bedside_links` lacks `created_by` audit column.
- `NEGATION_PATTERN` coverage, Hindi frequency defaults in `expandFrequencyDefaults`, WAV header validation when `buffers.length === 1`.
- Split `components/doctor-workspace.tsx` (711 lines) into `OrderForm`, `PatientBedRail`, `OrderHistoryList`.
- Replace `lg:grid-cols-5` in `components/nurse-workspace.tsx:196` with `auto-fill` grid for >5 beds.
- Isolate 30s clock tick in `nurse-workspace.tsx:80` so `NurseClinicalNotes` does not re-render every 30s.
- Deduplicate `formatDateTimeIST` in `qr-bedside-panel.tsx:138`, `foodLabel` in `lib/orders.ts:126-130`, JSON schemas in `scripts/smoke.ts:114-169`, and identical `createBedsideLinkSchema` / `revokeBedsideLinkSchema`.

*(6 smaller findings omitted: inline demo creds constant, `dispensedOrders.slice(0,12)` count, duplicate `lucide-react` import, `bg-[#1E40AF]` one-off in dispensary, `useMemo` lint disable in dispensary, brittle `[&_button]` selector in `staff-shell.tsx`.)*

---

## Suggested GitHub Issue Breakdown

| Proposed Issue | Scope | Audit IDs |
|---|---|---|
| **Fix safety gate bypasses & add regression tests** | Dropped negation, drug-dose/unit/AM-PM pairing, comma/compound numbers, word-boundary drug match | #1, #2, #3, #4 |
| **Fix stale draft publish & voice recorder bugs** | Clear draft on change, shared `use-audio-recorder`, stop side-effect in updater, `AlertDialog` confirms | #5, #14, #16, #18 |
| **Harden API security, rate limit & admitted checks** | Ask rate-limit table/RPC, Zod body, `dispensary` transcribe block, UUID check, `admitted` checks, 500 sanitization, fallback language | #6, #7, #9, #11, #12, #23, #27 |
| **DB migration: concurrency, indexes, RPCs & rule 9** | Unique approved index, `publish_instruction` RPC, late 1-day `OD` guard, 6 indexes, staff RLS/RPCs | #8, #10, #13, #22 |
| **UI module cleanup & shadcn token alignment** | Remove `cn` dep, align `globals.css` tokens, Radix `Tabs`/`Select`/`AlertDialog`, `sonner` toasts, `react-hook-form` | #15, #25, #26 |
| **Perf, Realtime consolidation & config hardening** | Single Realtime channel on `/nurse`, bounded queries, visibility-aware polling, Server Component `/login`, `site.webmanifest`, security headers | #17, #19, #20, #21, #24, #29 |
| **Template phrasing & Sarvam/IST polish** | `hourCycle: "h23"`, Indic singular `day` + o'clock words, danger-word synonyms, `id` tie-break, retry 502/504 | #28 |

---

## Test Coverage Gaps

- `lib/safety-gate.ts`: duplicate numbers, decimals (`2.5` vs `2.50`), comma numbers (`1,000`), compound words (`twenty five`, `one thousand`), drug-dose swap, dropped negation, `chunkTextForMayura` oversized single line/word.
- `lib/sarvam/client.ts`: zero tests for `isRetryableSarvamError` and `withSarvamRetry`.
- `lib/orders.ts`: zero tests for `formatTimeIST`, `formatDateTimeIST` (including `18:30Z` -> `00:00` IST), `formatFoodTiming`, blank allergy edge cases.
- `lib/bedside.ts`: `computeLinkExpiryIso` bounds, `isBedsideLinkActive` invalid `expires_at`, `familyAskLanguageSchema`.
- `lib/sarvam/tts.ts`: `concatWavBuffers` invalid header, truncated chunk, empty array.
- `lib/templates/`: unknown route fallback, multi-order `renderFullSchedule`.

---

Verdict: **Core demo loop works and privacy rules pass, but fix safety gate (#1–4), stale draft publish (#5), public ask rate-limit/Zod (#6–7), and `cn`/token bugs (#15) before clinical/judge demo.**
Lean: `-500 lines` estimated, `-1 dependency` (`cn`), plus consolidatable boilerplate via `lib/api.ts`, `lib/sarvam/tts-cache.ts`, `components/use-audio-recorder.ts`, and `lib/templates/` config map.
Not checked: live Vercel production Deployment Protection state, real 2-device Realtime QA, live phone QR/ask audio recording, and native-speaker verification of the 10 Indic templates.
