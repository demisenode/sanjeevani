# Plan. Tick as you go. Deploy on Day 1 and keep it deployed.

## Day 1, Dec 25: foundation
- [x] Next.js app, shadcn, env validation, .gitignore covers .env*
- [x] Apply migration, seed script, login and role routing
- [x] scripts/smoke.ts: one call each to STT, translate, TTS, chat
- [x] Document IA and Day 1 progress in docs/IA_AND_PROGRESS.md
- [x] Deploy to Vercel (`https://sanjeevani-rust.vercel.app`)
Done when: live URL, three logins work, a Hindi audio file plays. (Live URL verified `HTTP 200` on `/login`; disable Vercel Deployment Protection before judge sharing.)

## Day 2, Dec 26: core loop by typing
- [x] Order form (create_order), dispense, dose list, record dose, Realtime (code + unit tests + build verified; live 2-device QA next)
Done when: two devices update without refresh.

## Day 3, Dec 27: AI pipeline
- [ ] Mic recorder, transcribe, extract, confirm
- [ ] Templates, safety gate, audio, publish, tests
Done when: a spoken order becomes approved audio; an altered number blocks publishing.

## Day 4, Dec 28: family side
- [ ] QR, /b/[token], ask, escalate, nurse reply, vitals
Done when: a question from a real phone appears on the nurse screen.

## Day 5, Dec 29: ship
- [ ] Freeze features by noon, test on phone and desktop, README, demo video, submit by evening

Cut order if late: vitals, voice notes, language switch, spoken nurse reply.
Never cut: safety gate, escalation.

## Human only (the agent cannot do these)
- [ ] Confirm the Open Initiative track on Discord
- [ ] Native speaker checks Hindi and Tamil templates
- [ ] Social posts tagging @SarvamAI and @SarvamForDevs, added via the site form (up to 5/day)
- [ ] Product feedback form; final submission by the method announced on Discord

## Leaderboard rules (updated Dec 25, 2026 — uncapped)
- **Progress stage:** Started `10`, Building `30`, Shipped `50`
- **Sarvam products:** `10` each for first 3, then `5` each (Sanjeevani uses 4: Saaras, Sarvam 105B, Mayura, Bulbul → `35` pts)
- **Commits:** `5`/day + `15` bonus if you commit on all 5 days (`40` pts max across Dec 25–29)
- **Indian languages in app:** `2` each, up to 10 languages (`20` pts max; Sanjeevani supports 11 Bulbul `-IN` languages)
- **Live link:** `10` (`https://sanjeevani-rust.vercel.app`)
- **Demo video:** `10`
- **Clear README:** `5` (done)
- **Project score (review):** up to `50`
- **Social posts:** `4` each, up to `5`/day (`20` pts/day max)
- **Product feedback form:** `10` (once)
- **Tiebreaker:** earlier first update/post ranks higher.
