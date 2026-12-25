# Sanjeevani: rules for the coding agent

Hackathon prototype (Sarvam Year-End Hackathon). Submissions close 12 AM IST, Dec 30, 2026.
Judges decide 90% of the score, so one loop that visibly works beats many half features.

Loop: doctor speaks order -> confirms fields -> dispensary hands over -> nurse gives doses ->
doctor approves safety-checked instructions -> family scans QR, listens, asks -> nurse replies.

## Read before coding
- docs/SPEC.md: product, screens, API contracts, rules
- docs/SARVAM.md: models, endpoints, limits
- docs/TASKS.md: day plan and acceptance checks
- supabase/migrations/0001_init.sql: the schema. Change it only with a new migration.

## Stack
Next.js (latest stable, App Router, TypeScript strict), Tailwind, shadcn/ui, lucide-react,
Supabase (Postgres, Auth, Realtime, private Storage), sarvamai SDK, qrcode.react, zod, Vercel.
In Next.js 16 the request interceptor file is proxy.ts, not middleware.ts.
Read the docs that match the installed version. Do not code from memory of older versions.

## Never break these
1. SARVAM_API_KEY and SUPABASE_SECRET_KEY stay server-side. Never print, log or commit them.
2. No language model writes a dose, drug name, time or duration in patient-facing text.
   Those come from confirmed database fields and fixed templates.
3. Nothing reaches the family page unless a doctor approved it and it is not stale.
4. Extracted orders are drafts until a doctor confirms them.
5. The family page never shows diagnosis, full name or UHID.
6. Order and dose state changes go through the SQL functions, never direct table updates.
7. Use invented patients only. Show "Prototype, not for clinical use".
8. Never fake a Sarvam response in the app. If a call fails, show the error and a manual fallback.

## How to work
- **Always Plan & Find first before implementation.** Read the relevant code, docs, and schema to locate existing helpers and constraints before writing a plan or editing files.
- **Work from GitHub Issues & PRs.** For every task/slice:
  1. Ensure a GitHub Issue exists with goal, plan, files, and acceptance checks (create one if missing).
  2. Branch from `main` (e.g. `feat/issue-2-voice-extract` or `fix/issue-1-qa`).
  3. Implement in small verified slices: `typecheck`, `lint`, `test`, `build`, browser check where relevant.
  4. Push the branch and open a PR referencing `Closes #<issue>` (never push feature work directly to `main`).
- Before each task, say what you will change and how you will check it. Then do it.
- Check Sarvam calls against the installed skills and docs.sarvam.ai; SDK names change.
- Validate every route input with zod and check the caller's role.
- Ask me before: deleting data, changing the schema, adding a paid service, or cutting a feature.
- Keep UI large and simple: tablet-first for staff, phone-first for families.
- For any UI work, follow `.agents/skills/ui-design-laws/SKILL.md` (cause and effect, contrast, placement/measurements, uniqueness, simplicity, aesthetic hook).
- Write tests for the safety gate, template rendering and role checks. Skip tests elsewhere.
