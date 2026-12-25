# SyncCare: winning blueprint and system workflow

## The pitch and what to change

**SyncCare makes sure a family leaves the ward knowing exactly which medicine to give, when, in their own language, and gets a nurse when they are unsure.**

One study from eastern India found [over 36% of patients poorly understood their prescription instructions](https://medicaldialogues.in/amp/medicine/news/handwritten-prescriptions-pose-barrier-to-patient-understanding-indian-study-finds-150068). Lead with that problem, not with “hospital management system”.

Judges’ review is [90% of the score and the live leaderboard only 10%](https://www.sarvam.ai/year-end-hackathon). No judging criteria are published. So spend your effort on one loop that visibly works, and collect leaderboard points cheaply.

Three things should make it stand out:

1. **Safety-checked translation.** Dose numbers never come from a language model, and the doctor sees a back-translation before approving.
2. **Ask by voice, escalate to a human.** A relative asks in Tamil; the nurse reads it in English and replies; the reply is spoken back.
3. **One live loop across four screens**, from a spoken order to a recorded dose.

| Your draft | Problem | Fix |
| --- | --- | --- |
| Targets 30 + 15 + 20 + 10 points | These are leaderboard items, worth 10% overall | Build for the judges first |
| Sarvam-Translate covers 12 more languages | Bulbul speaks only 11, so those get no audio | Offer the 11 voice languages only |
| One status per medication order | A twice-daily drug is given many times | Add a row per scheduled dose |
| Voice fills the prescription form | Speech-to-text returns text, not fields | Add structured extraction with Sarvam 105B |
| Audio is saved as locked on generation | Nobody has approved it yet | Draft, then approve, then publish |
| QR uses patient ID; audio URL is public | Anyone with a link sees health data | Random expiring token, private storage |
| Deploy on Day 5 | One failure sinks the submission | Deploy on Day 1 |

## How the whole system works

*Diagram: One loop: spoken order to family, and back to the nurse (SyncCare end-to-end loop)*

+ 1\. Doctor speaks the order, then confirms the fields · Saaras v4 + Sarvam 105B; allergy and duplicate rules run before saving
+ 2\. Dispensary hands over to a named relative · Bed number or UHID lookup; who collected and when
+ 3\. Nurse gives each dose and records vitals · Due, given, held or missed, per scheduled time
+ 4\. Doctor approves the checked instructions (highlighted) · Templates + Mayura + back-translation, then Bulbul audio
+ 5\. Family scans the QR, listens, asks by voice · No login; answers only from approved instructions
+ 6\. Anything else goes to the nurse (highlighted) · English on the nurse tablet; reply spoken back in their language
+ 1\. Doctor speaks the order, then confirms the fields → 2. Dispensary hands over to a named relative
+ 2\. Dispensary hands over to a named relative → 3. Nurse gives each dose and records vitals
+ 3\. Nurse gives each dose and records vitals → 4. Doctor approves the checked instructions
+ 4\. Doctor approves the checked instructions → 5. Family scans the QR, listens, asks by voice
+ 5\. Family scans the QR, listens, asks by voice → 6. Anything else goes to the nurse
+ 6\. Anything else goes to the nurse ⇢ 3. Nurse gives each dose and records vitals: escalation (highlighted)

The tablets update live. The family page needs no app and no login.

1. **Admit.** A seeded patient has a bed, UHID, language, allergies and a QR link.
2. **Order.** The doctor says “Paracetamol 500 milligram, twice a day after food, three days”. The form fills; the doctor corrects and confirms. Nothing saves unconfirmed.
3. **Dispense.** The counter sees only pending orders for that bed, and records the relative who collected.
4. **Administer.** Confirming an order creates its dose times. The nurse confirms bed and patient name, then marks each dose.
5. **Instruct.** SyncCare drafts the script from active orders. The doctor adds advice, reads the back-translation, listens and publishes.
6. **Listen and ask.** The relative plays the audio and can record a question.
7. **Escalate.** Symptoms, dose changes and anything not in the script create a nurse ticket. Warning signs show “call the nurse now” at once.
8. **Discharge.** The link stays for the course of medicines, then expires.

| When this happens | SyncCare does this |
| --- | --- |
| An order changes or stops | Marks the audio stale and hides it until re-approved |
| A dose is overdue | Shows it red on the nurse dashboard |
| A dose is refused or held | Records the reason; the doctor sees it |
| The patient moves bed | Link stays with the patient, not the bed |
| The family has no smartphone | Nurse plays the audio from the tablet |
| A Sarvam call fails | Shows the text, keeps typing as a fallback, allows retry |

## Safety and privacy

A wrong dose in fluent Hindi is the worst failure this product can have, so make preventing it the headline.

**Translation safety gate**

1. Build dose lines from the confirmed fields using fixed sentence templates per language. No model writes a number, drug name or timing.
2. Translate only the free-text advice with Mayura.
3. Translate the result back to English and show it beside the original.
4. Code compares numbers in both. A mismatch blocks publishing. Negations such as “do not” are highlighted for the doctor.
5. Publishing stores who approved, when, and which order version.

Have a native speaker check the templates for each language you demo. Back-translation catches many errors, not all, so never call it verified.

**Privacy**

- The QR holds a random token; the database stores only its hash, with expiry and revoke.
- Audio sits in a private bucket and plays through short-lived signed URLs.
- The family page shows first name and bed only, never the diagnosis.
- Turn on row-level security on every table, with rules per staff role.
- Family questions reach the database through server routes only.
- Use invented patients only. Label the app a prototype, not for clinical use.

## Sarvam integration

Use five models, each doing a job the product needs. Call them only from server routes.

| Job | Model | Settings and limits |
| --- | --- | --- |
| Staff dictation | `saaras:v4` | `mode=codemix`; [30 s per REST request; up to 50 keyterms](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras) |
| Family questions | `saaras:v4` | `mode=translate` for English; a second `transcribe` call keeps their words |
| Text to order fields | `sarvam-105b` | `/v2` chat with [JSON schema output](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2), reasoning off; empty field when unsure |
| Advice translation | `mayura:v1` | `modern-colloquial`, international numerals, [1,000 characters per request](https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura) |
| Audio | `bulbul:v4-flash` | `pace=0.85`, [2,500 characters per REST request](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul), pronunciation dictionary for drug names |
| Question triage | `sarvam-105b-conversations` | Returns `answer` with the source line, or `escalate`; escalates on doubt |

- **Keyterms:** send this patient’s drugs first, then common ward terms.
- **Voices:** v4 Flash speaker IDs look like `name_language_style`. Pick them from the catalog; v3 names will not work.
- **Browser audio:** Saaras accepts WebM, so no WAV conversion is needed.
- **Credits:** you get [1,000 hackathon credits](https://www.sarvam.ai/year-end-hackathon/faq). Cache audio by a hash of text, language and voice.
- **Coding agent:** run `npx skills add sarvamai/skills` as your draft says, then check calls against the docs.
- **Beta track:** skip it unless you want to build around the new voices instead.

## Architecture and build spec

One Next.js app (App Router, TypeScript, Tailwind, shadcn/ui), Supabase (Postgres, Auth, Realtime, private Storage) and Vercel. Keep `SARVAM_API_KEY` and the Supabase service key on the server.

| Screen | Must have |
| --- | --- |
| `/doctor` | Bed list, mic to order, confirm form, instruction builder, approve, QR |
| `/dispensary` | Bed or UHID search, pending orders, collector name, mark dispensed |
| `/nurse` | Ward grid, dose list, give / hold / miss, vitals, handoff note, questions inbox |
| `/b/[token]` | Large play button, today’s schedule, language switch among approved versions, ask button |

| Server route | Does |
| --- | --- |
| `/api/sarvam/transcribe` | Audio to text |
| `/api/orders/extract` | Text to draft order JSON |
| `/api/instructions/draft` | Template, translate, back-translate, check, synthesize |
| `/api/instructions/publish` | Doctor-only approval |
| `/api/b/[token]/ask` | Transcribe, triage, answer or open a ticket |
| `/api/questions/[id]/reply` | Translate and speak the nurse’s reply |

```sql
create type user_role as enum ('doctor','nurse','dispensary');

create table staff_profiles (
  id uuid primary key references auth.users(id),
  full_name text not null,
  role user_role not null
);

create table patients (
  id uuid primary key default gen_random_uuid(),
  uhid text unique not null,
  full_name text not null,
  age int not null,
  bed_number text not null,
  language text not null check (language in ('hi-IN','en-IN','bn-IN','gu-IN','kn-IN','ml-IN','mr-IN','od-IN','pa-IN','ta-IN','te-IN')),
  allergies text[] not null default '{}',
  status text not null default 'admitted' check (status in ('admitted','discharged'))
);
create unique index one_patient_per_bed on patients(bed_number) where status = 'admitted';

create table medication_orders (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  prescribed_by uuid not null references staff_profiles(id),
  drug_name text not null,
  dose text not null,
  route text not null,
  times text[] not null,            -- {'08:00','20:00'}
  food text check (food in ('before','after','any')),
  days int not null,
  status text not null default 'prescribed' check (status in ('prescribed','dispensed','stopped')),
  dispensed_by uuid references staff_profiles(id),
  dispensed_at timestamptz,
  collected_by_name text,
  created_at timestamptz not null default now()
);

create table dose_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references medication_orders(id),
  due_at timestamptz not null,
  status text not null default 'due' check (status in ('due','given','held','missed','cancelled')),
  recorded_by uuid references staff_profiles(id),
  recorded_at timestamptz,
  reason text,
  unique (order_id, due_at)
);

create table clinical_notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  author_id uuid not null references staff_profiles(id),
  bp_systolic int, bp_diastolic int, pulse int, temp_c numeric(4,1), spo2 int,
  raw_transcript text,
  note_text text,
  created_at timestamptz not null default now()
);

create table bedside_instructions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  version int not null,
  language text not null,
  source_en text not null,
  translated text not null,
  back_translation text not null,
  audio_path text not null,
  status text not null default 'draft' check (status in ('draft','approved','stale')),
  approved_by uuid references staff_profiles(id),
  approved_at timestamptz,
  unique (patient_id, language, version)
);

create table bedside_links (
  token_hash text primary key,
  patient_id uuid not null references patients(id),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  original_text text not null,
  english_text text not null,
  urgent boolean not null default false,
  status text not null default 'open' check (status in ('open','answered')),
  reply_en text,
  reply_translated text,
  reply_audio_path text,
  replied_by uuid references staff_profiles(id),
  created_at timestamptz not null default now()
);

alter publication supabase_realtime add table
  medication_orders, dose_events, clinical_notes, bedside_instructions, questions;
```

The SQL leaves out row-level security policies; write them on Day 1. Add a database trigger that marks approved instructions stale when an order changes.

## Five-day plan and submission

Submissions close at [12 AM IST on Dec 30](https://www.sarvam.ai/year-end-hackathon/faq), so Dec 29 is the last full day. This plan assumes you build alone with a coding agent.

| Day | Build | Done when |
| --- | --- | --- |
| Dec 25 | Repo, schema, security rules, seed data, logins, Vercel deploy, one test call per model | A live URL and Hindi audio from a script |
| Dec 26 | Order form, dispense, dose list, Realtime | The loop works by typing, on two devices |
| Dec 27 | Dictation, extraction, templates, translation gate, audio | A spoken order becomes approved audio |
| Dec 28 | QR page, ask and escalate, spoken reply, vitals | A phone question reaches the nurse screen |
| Dec 29 | Freeze features by noon, test, record, README, submit by evening | Submitted with hours to spare |

Demo Hindi and Tamil well instead of eleven languages badly. If you fall behind, cut in this order: vitals, voice notes, language switch, spoken nurse reply. Keep the safety gate and escalation. Stretch only if done early: a “tell me what you will give tonight” teach-back check.

**Leaderboard, daily**

- [ ] Commit to the public repo every day, starting today
- [ ] Post progress, tagging @SarvamAI and @SarvamForDevs, and add it through the site form; [each approved post counts once](https://www.sarvam.ai/year-end-hackathon)
- [ ] Send the update form early: [reviews pause from 12 AM to 8 AM IST](https://www.sarvam.ai/year-end-hackathon/faq)
- [ ] Report one real rough edge through the product feedback form

**Two-minute demo**

| Time | Show |
| --- | --- |
| 0:00 | A relative holding a prescription they cannot read |
| 0:15 | Doctor speaks a Hinglish order; fields fill |
| 0:35 | Dispensary and nurse screens update live |
| 0:55 | Back-translation catches a changed number and blocks publishing |
| 1:15 | Phone scans QR; Tamil audio plays |
| 1:30 | Relative asks about a rash; nurse gets it in English and replies |
| 1:50 | Architecture and the models used |

For the blocked-publish shot, add a labeled demo switch that alters one number.

**Before submitting**

- [ ] Track: Open Initiative, [for ideas that fit no other track](https://www.sarvam.ai/year-end-hackathon/faq)
- [ ] Problem statement, all teammates, repo, live link, video
- [ ] README with judge logins, a sample QR, models used and known limits
- [ ] Final submission method from Discord; the site update form is not it

Some Sarvam pages list eight tracks without Open Initiative, while the FAQ lists nine. Confirm on Discord today.
