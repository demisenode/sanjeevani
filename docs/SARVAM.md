# Sarvam AI Usage in Sanjeevani

Sanjeevani uses the official `sarvamai` SDK (`^1.1.25`) **strictly server-side** with `SARVAM_API_KEY`. No Sarvam API keys, raw service endpoints, or internal app routes are exposed to the browser.

## Products & Models Used

| Product Area | Model | Mode / Config | Role in Sanjeevani |
| --- | --- | --- | --- |
| **Speech-to-Text (Staff Dictation)** | `saaras:v4` | `mode: "codemix"`, up to 50 keyterms, 30 s max clip (10 MB ceiling) | Transcribes doctor and nurse voice dictation in mixed Indian languages + English |
| **Speech-to-Text (Family Questions)** | `saaras:v4` | `mode: "transcribe"` and `mode: "translate"` | Captures spoken family questions in their language and produces English for triage and staff inbox |
| **Structured Order Extraction** | `sarvam-105b` | `completionsV2`, `response_format: json_schema`, `reasoning_effort: null`, `temperature: 0.1`, `max_tokens: 512` | Converts a dictated transcript into a **draft** medication order for doctor confirmation (never saved directly as active) |
| **Free-Text Translation** | `mayura:v1` | `formal` (default) or `modern-colloquial`, `numerals_format: "international"`, chunked at 1,000 chars | Translates doctor free-text bedside advice and nurse replies into the family's selected language |
| **Safety-Gate Back-Translation** | `sarvam-translate:v1` | `formal` back-translation to English, `numerals_format: "international"` | Back-translates patient-facing text into English for side-by-side doctor safety review; preserves numeric dose/time tokens faithfully |
| **Text-to-Speech (Bedside Audio)** | `bulbul:v4-flash` | `pace: 0.85`, speaker `shubh_enhi_ads`, `output_audio_codec: "wav"`, chunked at 2,400 chars (2,500 documented limit) | Generates calm bedside audio playback for approved family instructions and replies |
| **Family Question Triage** | `sarvam-105b-conversations` | `completionsV2`, `response_format: json_schema`, `max_tokens: 256` | Checks whether a family question can be answered strictly by pointing to an approved instruction line or must escalate to a nurse |
| **Front-Desk Query Triage (Reception)** | `sarvam-prism` | `decisions.create` (`choice`, `noul`, `score`) | Returns calibrated category, clinical-referral probability, and urgency score as a draft suggestion on reception query tickets (no auto-submit) |
| **Document Classify & Extract (Reception)** | `sarvam-vision-v1` (`docAi`) | Async `classify` + `extract` (`mode: "basic"`, `auto_orient: true`, `output_format: "json"`) | Suggests document category, extracts ID/metadata fields with confidence scores, and flags patient-name mismatches before manual reception verify |
| **Voice Dictation & Intake (Reception)** | `dictate` (`POST /v2/dictate`) | `mode: "codemix"`, `style: { preset: "clean" }`, optional `output_rules` JSON (`or-IN` mapped for Odia) | Cleans spoken front-desk query notes and prefills new-patient admission drafts in one call (manual review required) |
| **Semantic Search (Token Factory Embeddings)** | `embeddinggemma-2` (`POST /v2/embeddings`) | OpenAI-compatible Token Factory endpoint, 768-dim normalized vectors, required query/document task prefixes, Redis-cached | Ranks front-desk reception queries semantically via cosine similarity (read-only helper; falls back to keyword search) |

## Supported Languages (11 Bulbul `-IN` Locales)

`hi-IN` Hindi · `en-IN` English · `bn-IN` Bengali · `gu-IN` Gujarati · `kn-IN` Kannada · `ml-IN` Malayalam · `mr-IN` Marathi · `od-IN` Odia · `pa-IN` Punjabi · `ta-IN` Tamil · `te-IN` Telugu

## Runtime & Reliability Safeguards

- **Server-only client:** `lib/sarvam/client.ts` enforces `import "server-only"`. `SARVAM_API_KEY` is validated with Zod and never sent to client components.
- **Retry with jittered backoff:** Retries transient HTTP statuses (`429`, `502`, `503`, `504`) and network errors (`ECONNRESET`, `ETIMEDOUT`, `ECONNREFUSED`, `ENOTFOUND`, socket hang ups) with delays `[500 ms, 1200 ms]` plus up to 25% jitter.
- **MIME normalization:** Strips codec parameters (e.g., `audio/webm;codecs=opus` -> `audio/webm`) before calling `saaras:v4`, because Sarvam rejects parameterized MIME types.
- **Audio caching (SHA-256):** Generated WAV files are cached in private Supabase Storage under `tts/<sha256>.wav`, keyed by `model`, `voice`, `language`, `pace`, and `text` to avoid redundant TTS credit spend.
- **Full-script chunking (no truncation):** Long translation inputs and TTS scripts are chunked rather than sliced so no part of a patient-facing instruction is silently dropped. Multi-chunk WAV buffers are concatenated cleanly.
- **Null-content guard:** Chat completions with empty or `null` content are treated as "no result" and surface a clear manual fallback.
- **Deterministic keyterms:** Active patient drugs are placed first in `saaras:v4` keyterms, followed by defaults: `paracetamol`, `amoxicillin`, `SpO2`, `BD`, `TDS`, `OD`, `SOS`, `IV`, `saline`.

## Safety Boundary

- **No LLM writes doses, drug names, routes, times, or durations** in patient-facing text or audio. Those values come strictly from confirmed database fields and fixed templates.
- Extracted orders remain **drafts** until a doctor confirms them.
- Family questions mentioning symptoms, dose changes, missed doses, other medicines, or any uncertainty **escalate** to the nurse queue.
- Failed Sarvam calls never fake responses; the UI displays the error and a manual fallback.

## Structured Schemas

### Order Extraction (`sarvam-105b`)

```json
{
  "drug_name": "string | null",
  "dose": "string | null",
  "route": "string | null",
  "times": ["HH:MM"],
  "food": "before | after | any | null",
  "days": "integer | null",
  "unclear": ["string"]
}
```

System prompt extracts only what was spoken. Doubtful values are left `null` and listed in `unclear`. Default clock times come from code (`OD`: `08:00`; `BD`: `08:00, 20:00`; `TDS`: `08:00, 14:00, 20:00`) and require doctor confirmation.

### Family Question Triage (`sarvam-105b-conversations`)

```json
{
  "action": "answer | escalate",
  "line_index": "integer | null",
  "urgent": "boolean"
}
```

## Live Smoke Check Notes (`sarvamai@1.1.25`)

Verified via `npm run smoke` (Dec 25, 2026):

- `bulbul:v4-flash` (`hi-IN`, `pace: 0.85`, `shubh_enhi_ads`, `wav`): PASS (1.6 s, 372 KB)
- `saaras:v4` (`codemix`, `hi-IN`, `keyterms`): PASS (0.4 s)
- `mayura:v1` (`en-IN` -> `hi-IN`, `modern-colloquial`, `numerals_format: "international"`): PASS (0.8 s)
- `sarvam-105b` (`completionsV2`, `json_schema`, `reasoning_effort: null`): PASS (0.4 s)
- `sarvam-105b-conversations` (`completionsV2`, `json_schema`): PASS (0.17 s); escalated food-timing question correctly
