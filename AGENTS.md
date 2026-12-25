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
9. Call staff SQL RPCs (`create_order`, `dispense_order`, `record_dose`, `stop_order`) with the session client (`lib/supabase/server.ts`, preserving `auth.uid()`), never `lib/supabase/admin.ts`. Reserve `admin.ts` for `bedside_links`, `/b/[token]`, `bedside-audio` signed URLs, and admin scripts.

## How to work
- **Always Plan & Find first before implementation.** Read the relevant code, docs, and schema to locate existing helpers and constraints before writing a plan or editing files.
- **Stage explicit files only.** Check `git status -s` before committing; never run `git add -A` or `git add .` when unrelated edits exist in the working tree. Before pushing to a public repo, verify no `.env`/secret files are tracked (`git ls-files`).
- **Work from GitHub Issues & PRs.** For every task/slice:
  1. Ensure a GitHub Issue exists with goal, plan, files, and acceptance checks (create one if missing).
  2. Branch from `main` (e.g. `feat/issue-2-voice-extract` or `fix/issue-1-qa`).
  3. Implement in small verified slices: `typecheck`, `lint`, `test`, `build`, browser check where relevant.
  4. Push the branch and open a PR referencing `Closes #<issue>` (never push feature work directly to `main`).
- Before each task, say what you will change and how you will check it. Then do it.
- Check Sarvam calls against the installed skills and docs.sarvam.ai; SDK names change.
- Validate every route input with zod and check the caller's role.
- Ask me before: deleting data, changing the schema, adding a paid service, or cutting a feature.
- Keep UI large and simple: tablet-first for staff, phone-first for families. Use `DESIGN.md` tokens and prefer `shadcn/ui` (`components/ui/*`) over hand-rolled primitives.
- For any UI work, follow `.agents/skills/ui-design-laws/SKILL.md` (cause and effect, contrast, placement/measurements, uniqueness, simplicity, aesthetic hook).
- Write tests for the safety gate, template rendering and role checks. Skip tests elsewhere.
- App brand is **Sanjeevani**. Keep repo folder (`SyncCare`) and Supabase project (`sync-care`, ref `cdrsytsulelyyolnmbat`) unchanged unless asked.
- Project-local Supabase CLI v3 defaults to local Docker; always pass `--remote` for the linked project (e.g. `npx supabase migration list --remote`, `npx supabase db push --remote --yes`).
- Stage explicit paths and review `git diff --cached --stat` before committing; never chain `git add` on large directories (e.g. `.agents/`) directly into `git commit`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
