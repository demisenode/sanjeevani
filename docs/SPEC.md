# Sanjeevani spec

## One line
A family leaves the ward knowing which medicine to give, when, in their own language,
and reaches a nurse when unsure.

## Users and screens
| Route | User | Must have |
| --- | --- | --- |
| /login | staff | email + password, redirect by role |
| /doctor | doctor | bed list, mic, order confirm form, instruction builder, approve, QR |
| /dispensary | dispensary | search by bed or UHID, pending orders, collector name, mark dispensed |
| /nurse | nurse | ward grid, due doses, given/held/missed, vitals, handoff note, questions inbox |
| /b/[token] | family, no login | large play button, today's schedule, approved languages, ask button |

Status colours: prescribed yellow, dispensed blue, given green, overdue red. Always pair colour with text.

## Languages
11 only (those Bulbul can speak): hi en bn gu kn ml mr od pa ta te (all -IN). Demo hi-IN and ta-IN.

## Workflow rules
- create_order() saves the order and generates one dose_events row per time per day (Asia/Kolkata).
  Past times on the first day are skipped.
- Before create_order, the server or UI checks: drug name against patients.allergies, and an active
  order for the same drug. Either one shows a blocking warning the doctor must acknowledge.
  Call it a simple name match, not an interaction checker.
- dispense_order() needs status prescribed and a collector name.
- Nurse confirms bed + name, then record_dose(). held and missed need a reason.
- A new, changed or stopped order marks instructions stale (database trigger).
- Overdue = status due and due_at older than 30 minutes. Computed in the UI.
- Link expires at the end of the longest course, plus one day. Doctor can revoke it.

## API routes
All staff routes check the session and role. All bodies validated with zod.

| Route | Role | Input | Output |
| --- | --- | --- | --- |
| POST /api/b/[token]/ask | public (token) | audio (multipart) | {kind:"answer", text, audioUrl} or {kind:"escalated", urgent} |
| GET /api/b/[token]/replies | public (token) | token param | nurse replies list |
| POST /api/bedside-links | doctor | {patientId} | {url, token/meta} |
| POST /api/bedside-links/revoke | doctor | {id} or {patientId} | {ok} |
| POST /api/clinical-notes | nurse or doctor | note payload | {id/ok} |
| POST /api/doses/[id]/record | nurse | status, reason?, bed/name confirm | {ok} |
| POST /api/instructions/draft | doctor | {patientId, language, adviceEn} | {id, translated, backTranslation, audioUrl, checks} |
| POST /api/instructions/publish | doctor | {id} | {url} |
| POST /api/orders | doctor | confirmed order fields | {id/order} |
| POST /api/orders/[id]/dispense | dispensary | {collectorName} | {ok} |
| POST /api/orders/[id]/stop | doctor | reason? | {ok} |
| POST /api/orders/extract | doctor | {patientId, transcript} | draft order (schema in SARVAM.md) |
| POST /api/questions/[id]/reply | nurse or doctor | {replyEn} | {ok} |
| POST /api/sarvam/transcribe | staff | audio (multipart), patientId, mode | {transcript} |

## Safety gate (instructions/draft)
1. Read active orders from the database.
2. Render dose lines per language from fixed templates in lib/templates/{lang}.ts.
   English template too, so the doctor compares like with like.
3. Translate only adviceEn with Mayura.
4. Back-translate the full translated script to English with `sarvam-translate:v1`.
5. Compare the multiset of numbers (normalise native digits and number words) and each drug name
   between source and back-translation. A missing or changed value sets checks.ok = false.
6. Highlight negations (not, no, never, avoid, stop) for the doctor to check.
7. publish refuses when checks.ok is false or the orders changed after the draft.
Demo switch: with NEXT_PUBLIC_DEMO_MODE=1, a clearly labelled button alters one number in the
translation so the block can be shown.

## Ask and escalate
1. Verify token (hash, expiry, revoked). Limit to 10 questions per hour per link. Max 30 s audio.
2. Transcribe twice: original language and English.
3. Danger words (breathing, chest pain, unconscious, seizure, heavy bleeding, swelling of face)
   in code: show "Call the nurse now" at once and open an urgent ticket.
4. Triage model may answer only by pointing to a line of the approved script. The server returns
   that stored line, never model-written text. Otherwise escalate.
5. Nurse reply: translate, show the nurse the back-translation, then speak it on the family page.
   The family page polls every 5 s through the server; it has no direct database access.

## Security
- Token: 32 random bytes, only SHA-256 stored. Signed audio URLs, 10 minutes.
- Private bucket bedside-audio. RLS on every table (see migration).

## Seed data
5 invented patients (mixed hi-IN, ta-IN, bn-IN, te-IN), one with a penicillin allergy.
3 staff accounts: doctor, nurse, dispensary. Seed with a script using the server key.

## Out of scope
Lab portal, billing, inventory, admin analytics, voice cloning, native apps.
