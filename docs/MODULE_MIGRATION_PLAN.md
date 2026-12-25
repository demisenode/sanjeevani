# Sanjeevani — Module & Library Adoption Plan

Goal: Replace hand-rolled UI, validation, state, audio, and API boilerplate with battle-tested libraries (preferring packages already installed) and small shared internal modules.

---

## 1. Remove Duplicate / Wrong Dependencies

| Package | Action | Why |
|---|---|---|
| `cn` (`^0.5.2`) | **Uninstall** | Repo already has `lib/utils.ts` using `clsx` + `tailwind-merge`. Only `components/ui/{alert,checkbox,separator,textarea}.tsx` import `"cn"`; switch them to `@/lib/utils`. |

---

## 2. UI & UX Library Replacements

### Already installed (`radix-ui` `^1.9.1`, `lucide-react`, `class-variance-authority`, `qrcode.react`)

| Hand-rolled pattern | Where | Replace with |
|---|---|---|
| Custom `role="tablist"` lacking keyboard nav | `components/family-bedside-view.tsx:290-330` | shadcn `Tabs` (`radix-ui`) |
| Native `<select>` dropdowns | `components/doctor-workspace.tsx:459,479`, `components/instruction-builder.tsx:148,177` | shadcn `Select` (`radix-ui`) |
| One-click irreversible "Stop order" & "Revoke links" | `components/doctor-workspace.tsx:659`, `components/qr-bedside-panel.tsx:101` | shadcn `AlertDialog` (`radix-ui`) |
| Inline held/missed reason box | `components/nurse-workspace.tsx:355-370` | shadcn `Dialog` (`radix-ui`) or `Popover` |
| Hand-styled `<a className="inline-flex...">` | `components/qr-bedside-panel.tsx:149` | `<Button asChild><a ... /></Button>` (`radix-ui` `Slot`) |
| Legacy teal hand-styled primitives | `components/ui/{card,input,label,badge,button}.tsx` | Align with shadcn tokens in `app/globals.css` |

### High-value npm packages worth adding (ask user before adding)

| Package | Replaces | Where |
|---|---|---|
| `sonner` | Inline success/error alerts that scroll out of view, silent sign-out/copy failures | Global `<Toaster />` in `app/layout.tsx`, all workspaces |
| `react-hook-form` + `@hookform/resolvers` | Multi-field `useState` + manual Zod parsing (`parsed.error.issues[0]`) | `components/doctor-workspace.tsx:84-93`, `components/nurse-clinical-notes.tsx:52-90` |
| `swr` *(optional)* | Hand-rolled `setInterval` fetch loop without visibility pause, backoff, or abort | `components/family-bedside-view.tsx:112-135` |
| `vaul` *(optional)* | Mobile bottom sheet for nurse held/missed reason or family question composer | Phone-first `/b/[token]` & tablet `/nurse` |
| `cmdk` *(optional)* | Linear bed rail when ward grows past 10–15 beds | `components/doctor-workspace.tsx`, `components/nurse-workspace.tsx` |

---

## 3. Shared Internal Modules (eliminate copy-paste)

| New/Updated Module | Deduplicates | Estimated Savings |
|---|---|---|
| `lib/api.ts` (`requireStaffRole`, `parseJsonBody`, `parseUuidParam`) | Repeated auth/role/JSON/Zod/error boilerplate across 11 staff API routes | ~200 lines |
| `lib/sarvam/tts-cache.ts` (`getOrCreateTtsSignedUrl`) | Identical SHA-256 cache + redundant `list()` + upload + signed URL block in `draft`, `ask`, `reply` | ~110 lines + fewer Storage round-trips |
| `lib/bedside.ts` (`resolveActiveBedsideLink`) | Token length check + SHA-256 hash + DB lookup + active/admitted check across `/b/[token]`, `ask`, `replies` | ~60 lines |
| `lib/constants.ts` (`isSupportedLanguage`) | Duplicated in `ask/route.ts:31`, `reply/route.ts:20`, `transcribe/route.ts:12` | ~20 lines |
| `components/use-audio-recorder.ts` | Duplicated `MediaRecorder` MIME/extension/timer/cleanup logic in `voice-order-dictation.tsx` and `family-bedside-view.tsx` | ~90 lines + fixes timer/unmount bugs |
| `lib/templates/index.ts` (single config map + shared `renderDoseLine`) | 11 near-identical template files (`lib/templates/*.ts`) | ~200 lines + stops drift |
| `lib/orders.ts` (`foodLabel` reuse) | Duplicate food timing map vs `lib/templates/en-IN.ts` | ~15 lines |
| `scripts/smoke.ts` | Re-export & import `ORDER_EXTRACT_JSON_SCHEMA` / `TRIAGE_JSON_SCHEMA` instead of copying | ~55 lines |

---

## 4. Keep Stdlib (do NOT add unnecessary packages)

- **Dates & IST timezone:** Keep native `Intl.DateTimeFormat` with `hourCycle: "h23"` hoisted to module scope. Do **not** add `date-fns` or `dayjs`.
- **Retries:** Keep `withSarvamRetry` (~25 lines) with `502`/`504`/network error handling + jitter. Do **not** add `p-retry`.
- **11 fixed dose templates:** Keep plain TypeScript maps/config. Do **not** add `i18next` or `next-intl` — safety-critical templates must remain strictly typed and auditable without runtime message lookup magic.
- **UUID / hashing:** Keep `node:crypto` and Zod v4 `z.uuid()`.
- **QR codes:** Keep `qrcode.react` (already installed).

---

## 5. Rollout Order

1. **Quick zero-risk cleanup:** Uninstall `cn`, fix 4 imports, align `app/globals.css` tokens, reuse `formatDateTimeIST` and `APP_NAME`.
2. **Safety & bug fixes using existing `radix-ui`:** Add `AlertDialog` for Stop order & Revoke links, `Tabs` for family guide, `Select` for language/mode/route, extract `components/use-audio-recorder.ts`.
3. **Backend module consolidation:** Add `lib/api.ts`, `lib/sarvam/tts-cache.ts`, `resolveActiveBedsideLink`, `isSupportedLanguage`.
4. **Optional UX upgrades (after user OK):** Install `sonner` for toasts and `react-hook-form` + `@hookform/resolvers` for order/vitals forms.
