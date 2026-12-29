<div align="center">

<img src="public/icon-192.png" alt="Sanjeevani logo" width="88" height="88" />

# Sanjeevani

**Multilingual hospital bedside medication safety for Indian wards.**

*Speak the order. Verify every dose. Deliver clear audio in the family's language.*

**[Live Demo](https://sanjeevani-rust.vercel.app)** · [Demo Videos](#demo-videos) · [Demo Accounts](#demo-accounts) · [Quick Start](#quick-start)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth%20%2B%20Realtime-3FCF8E?style=flat-square&logo=supabase&logoColor=white)
![Sarvam AI](https://img.shields.io/badge/Sarvam%20AI-STT%20%C2%B7%20Translate%20%C2%B7%20TTS%20%C2%B7%20LLM%20%C2%B7%20DocAI%20%C2%B7%20Prism%20%C2%B7%20Dictate%20%C2%B7%20Embeddings-0F3D6E?style=flat-square)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![CI](https://github.com/demisenode/sanjeevani/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

**Prototype — not for clinical use.** Built with invented patient data for the Sarvam Year-End Hackathon (Dec 2026).

</div>

---

## Contents

- [Why Sanjeevani](#why-sanjeevani)
- [Demo Videos](#demo-videos)
- [Core Loop](#core-loop)
- [Screens](#screens)
- [Safety Guarantees](#safety-guarantees)
- [Tech Stack](#tech-stack)
- [Supported Languages](#supported-languages)
- [Quick Start](#quick-start)
- [Private Configuration & Endpoints](#private-configuration--endpoints)
- [Environment Variables](#environment-variables)
- [Demo Accounts](#demo-accounts)
- [Scripts & Testing](#scripts--testing)
- [Roadmap](#roadmap)
- [Documentation](#documentation)

---

## Why Sanjeevani

In busy Indian hospital wards, medication instructions often break down between verbal doctor orders, dispensary handover, shift changes, and discharge counseling across languages.

**Sanjeevani** keeps one verified source of truth from prescription to bedside:

> *A family leaves the ward knowing which medicine to give, when, in their own language, and reaches a nurse when unsure.*

---

## Demo Videos

### Full App Demo (`57s` · `16:9` landscape · Sarvam `bulbul:v4-pro`)
Complete end-to-end showcase across all 6 roles (Reception, Doctor, Dispensary, Nurse, Admin, and live Family QR `/b/[token]`) with single-state Safety Gate verification and expressive Sarvam `bulbul:v4-pro` narration.

https://github.com/user-attachments/assets/488313f0-563d-4b38-86a5-df1015fcd09c

### Detailed Demo (`95s` · `16:9` landscape)
Full end-to-end walkthrough: voice order, safety gate block & pass, realtime sync, family QR, language switch, and danger-word escalation.

https://github.com/user-attachments/assets/e3fc35f3-74f4-46f4-9b62-10e0b7412326

### Quick Demo (`33s` · `9:16` vertical)
Short vertical showcase.

https://github.com/user-attachments/assets/ea60334c-5022-414b-96a5-e644e836d66f

---

## Core Loop

```mermaid
flowchart LR
  D[Doctor speaks or types order] --> C[Doctor confirms fields]
  C --> P[Dispensary hands over]
  P --> N[Nurse records doses]
  N --> S[Doctor approves safety-checked guide]
  S --> F[Family scans QR, listens, asks]
  F --> R[Nurse replies with back-translation]
```

| Role | Route | What they do |
| --- | --- | --- |
| **Doctor** | `/doctor` | View ward beds, dictate/type/confirm medication orders, stop orders, set discharge readiness, approve safety-checked bedside guides, generate & share QR |
| **Dispensary** | `/dispensary` | Search pending orders by bed or UHID, record collector name, mark dispensed |
| **Nurse** | `/nurse` | Monitor ward grid with persistent bed dock, track due & overdue doses (>30 min), record `given` / `held` / `missed`, reply to family questions, use read-only **Sarvam Cowork** shift copilot drawer |
| **Receptionist** | `/reception` | Manage stays/admissions (`/reception/patients`), bed transfers, discharge execution, upload & verify patient documents (`/reception/documents`) with draft-only DocAI extraction, and triage/search standalone front-desk queries (`/reception/queries`) |
| **Admin** | `/admin` | Manage staff accounts & password resets (`/admin/staff`), ward beds (`/admin/beds`), bedside link revocation, analytics, and audit logs (`/admin/audit`) |
| **Family** | `/b/[token]` | No login required. Large `0.85x` audio player, today's schedule, 11 languages, two-way **Talk to Care Assistant** voice loop, active-stay check-in prompts, instant nurse escalation for danger words |

---

## Screens

| Login | Doctor workspace |
| --- | --- |
| ![Sanjeevani login screen](docs/mockups/01-login.png) | ![Doctor workspace with voice order and safety gate](docs/mockups/02-doctor.png) |

| Dispensary queue | Nurse ward grid |
| --- | --- |
| ![Dispensary handover queue](docs/mockups/03-dispensary.png) | ![Nurse ward grid with due and overdue doses](docs/mockups/04-nurse.png) |

<p align="center">
  <img src="docs/mockups/05-family-bedside.png" alt="Family bedside guide on mobile in Hindi" width="280" />
</p>

*Design mockups from `docs/mockups/` showing the full prescription-to-bedside loop.*

---

## Safety Guarantees

1. **No LLM writes doses.** Drug names, doses, routes, times, and durations come strictly from confirmed database fields and fixed language templates.
2. **Doctor approval & staleness gate.** Nothing reaches `/b/[token]` unless a doctor approved it and orders have not changed since. A Postgres trigger automatically marks instructions `stale` on order insert, edit, or stop (dispensing does not).
3. **Strict family privacy.** The public `/b/[token]` page never shows diagnosis, full name, or UHID — only the bed number.
4. **State transitions via SQL RPCs.** Order and dose updates go through `create_order()`, `stop_order()`, `dispense_order()`, and `record_dose()` with caller role checks (`auth.uid()`).
5. **Server-only secrets.** `SARVAM_API_KEY` and `SUPABASE_SECRET_KEY` never reach the browser.
6. **No faked AI responses.** Failed Sarvam calls surface explicit errors and manual fallbacks.

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript (strict), Tailwind CSS v4, shadcn-style UI (`cva`, `radix-ui`, `lucide-react`), Motion
- **Backend & Data:** Supabase (Postgres with RLS, Auth, Realtime, private Storage buckets for `bedside-audio` and patient documents)
- **Caching & Notifications (Optional):** Upstash Redis HTTP (read caching & rate limiting), Resend (email notifications for bedside links)
- **AI (Sarvam AI via `sarvamai` `^1.1.25`):**
  - `saaras:v4` — speech-to-text dictation & family questions (`codemix`, `transcribe`, `translate`)
  - `sarvam-105b` — structured draft medication order extraction
  - `mayura:v1` — free-text bedside advice & nurse reply translation
  - `sarvam-translate:v1` — formal safety-gate back-translation to English
  - `bulbul:v4-flash` — calm `0.85x` bedside audio synthesis (SHA-256 cached in private Storage)
  - `sarvam-105b-conversations` — family question triage (points to approved lines only or escalates)
  - `sarvam-prism` (`decisions`) — draft-only category, clinical-referral, and urgency triage for front-desk reception queries
  - `sarvam-vision-v1` (`docAi`) — async document classify & extract with confidence scores for manual reception verification
  - `dictate` — voice dictation & structured draft intake for reception queries and new admissions
  - `embeddinggemma-2` — 768-dim semantic search across front-desk reception queries (with keyword fallback)
  - **Sarvam Cowork (MCP)** — read-only nurse shift copilot drawer and hosted read-only MCP endpoint
- **Validation & Hosting:** Zod v4, `qrcode.react`, Vercel

---

## Supported Languages

All 11 Indian languages supported by Bulbul TTS (`-IN`):

`hi-IN` Hindi · `en-IN` English · `bn-IN` Bengali · `gu-IN` Gujarati · `kn-IN` Kannada · `ml-IN` Malayalam · `mr-IN` Marathi · `od-IN` Odia · `pa-IN` Punjabi · `ta-IN` Tamil · `te-IN` Telugu

Primary demo languages: **Hindi (`hi-IN`)** and **Tamil (`ta-IN`)**.

---

## Quick Start

### Prerequisites

- Node.js 22+ (Node 24 works with `process.loadEnvFile`)
- A [Supabase](https://supabase.com) project
- A [Sarvam AI](https://www.sarvam.ai) API key

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Fill in the values listed in [Environment Variables](#environment-variables).

### 3. Apply database schema

Database migrations are kept private outside this repository. Apply your Supabase schema, RLS policies, triggers, and RPCs to your linked project before seeding.

### 4. Seed demo accounts, patients & queries

Idempotently creates 5 demo staff accounts, ward beds, invented patients/stays, sample orders, and 14 demo reception queries:

```bash
npm run seed
```

### 5. Run Sarvam smoke check (optional, uses minimal credits)

```bash
npm run smoke
```

### 6. Start the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

| Variable | Scope | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase anon / publishable key |
| `SUPABASE_SECRET_KEY` | Server only | Supabase service-role key (never expose to client) |
| `SARVAM_API_KEY` | Server only | Sarvam AI subscription key |
| `NEXT_PUBLIC_APP_URL` | Public | Canonical app URL (e.g. `http://localhost:3000` or Vercel URL) |
| `NEXT_PUBLIC_DEMO_MODE` | Public | Set to `1` to enable hackathon demo helpers |
| `UPSTASH_REDIS_REST_URL` | Server only (optional) | Upstash Redis REST URL for read caching & rate limiting |
| `UPSTASH_REDIS_REST_TOKEN` | Server only (optional) | Upstash Redis REST token |
| `RESEND_API_KEY` | Server only (optional) | Resend API key for bedside-link email notifications |
| `RESEND_FROM_EMAIL` | Server only (optional) | Sender address (defaults to `Sanjeevani <sanjeevani@madratprana.in>`) |
| `SEED_PASSWORD` | Script only | Optional password override for `npm run seed` |

---

## Demo Accounts

All seeded accounts and patients are **invented demo data**.

| Role | Email | Workspace |
| --- | --- | --- |
| Doctor | `doctor@sanjeevani.demo` | `/doctor` |
| Nurse | `nurse@sanjeevani.demo` | `/nurse` |
| Dispensary | `dispensary@sanjeevani.demo` | `/dispensary` |
| Receptionist | `receptionist@sanjeevani.demo` | `/reception` |
| Admin | `admin@sanjeevani.demo` | `/admin` |

> Demo password is shared privately in the hackathon submission form (not committed to this public repo).

Default demo beds: `101` (hi-IN), `102` (ta-IN, allergy: `Penicillin`), `103` (bn-IN), `104` (te-IN), `105` (hi-IN).

### 60-Second Judge Walkthrough

1. Sign in as **Doctor** (`doctor@sanjeevani.demo`) on `/doctor`. Pick Bed `101`, dictate or type an order, confirm the structured fields, and save.
2. Draft the bedside guide — inspect the side-by-side safety gate (source English, translated Hindi/Tamil, back-translated English) — then publish and generate the QR link.
3. Sign in as **Dispensary** (`dispensary@sanjeevani.demo`) on `/dispensary`. Record a collector name and mark the order dispensed.
4. Sign in as **Nurse** (`nurse@sanjeevani.demo`) on `/nurse`. Record a dose as `given` and watch status update across tabs via Realtime.
5. Open the Bed `101` QR URL (`/b/[token]`) on a phone — no login required. Play the calm `0.85x` audio, switch languages, ask a question, and see it reach the nurse queue.

---

## Scripts & Testing

```bash
npm run dev                 # Start local development server
npm run typecheck           # Run TypeScript compiler check
npm run lint                # Run ESLint
npm test                    # Run unit tests (node --import tsx --test; 111 tests passing across 16 files)
npm run build               # Production build
npm run seed                # Idempotent Supabase seed
npm run smoke               # Live check of Sarvam STT, Translate, TTS, Chat & Storage
npm run cleanup:documents   # Clean up orphaned patient document uploads
```

### Code review

CodeRabbit is configured in [`.coderabbit.yaml`](.coderabbit.yaml) with path rules and a
pre-merge check for safety invariants.

While this public repository has fewer than 10 stars, CodeRabbit skips automatic reviews. On each
pull request, trigger one by commenting `@coderabbitai review` (or ticking **Trigger review** in the
CodeRabbit comment). Free OSS reviews are rate-limited, so trigger after the PR is ready.

Vercel environment variables must target both `production` and `preview`; otherwise pull-request
preview builds fail during prerender with a Zod invalid_type error from `lib/env.ts`.

---

## Roadmap

- [x] **Day 1 (Dec 25):** Foundation, Supabase schema & RLS, auth & role routing, Sarvam smoke test, Hindi audio playback, Vercel deploy (public judge access verified)
- [x] **Day 2 (Dec 26):** Order form (`create_order`), allergy & duplicate warnings, dispensary handover, nurse dose recording, Realtime sync (2-device QA verified)
- [x] **Day 3 (Dec 27):** Voice dictation, order extraction, fixed templates, safety gate, back-translation, TTS caching, publish flow
- [x] **Day 4 (Dec 28):** QR generation, public `/b/[token]` guide, family questions, danger-word escalation, nurse reply (phone QA verified)
- [x] **Day 5 (Dec 29):** Reception module (admissions, documents, queries, DocAI/Prism/Dictate/Embeddings), Admin dashboard & audit logs, Nurse Cowork shift copilot & read-only MCP endpoint, two-way family voice loop, Upstash Redis caching, Resend email notifications, demo video, final submission

---

## Private Configuration & Endpoints

Internal API endpoint definitions, database migration files, service credentials, and project-specific Supabase identifiers are intentionally kept private and omitted from this public README.

- Configure all required keys and service URLs strictly through local `.env.local` (gitignored) or deployment environment settings.
- Server-side secrets (`SARVAM_API_KEY`, `SUPABASE_SECRET_KEY`) must never be exposed to client code or committed to git.
- Request/response contracts and internal endpoint details are maintained privately outside the public overview.

## Documentation

- [`docs/SARVAM.md`](docs/SARVAM.md) — Sarvam AI products, models, limits, and runtime configuration used in Sanjeevani
- [`docs/TEMPLATE_REVIEW.md`](docs/TEMPLATE_REVIEW.md) — Native-speaker review ledger for fixed language templates

Internal specifications, API endpoint contracts, audit logs, and progress docs are kept private outside this repository.

---

## Disclaimer

**Prototype, not for clinical use.** Do not enter real patient information. All patient records, UHIDs, and clinical scenarios in this repository are synthetic.
