# Sarvam reference (checked Dec 25, 2026; verify against docs.sarvam.ai)

Base https://api.sarvam.ai, header `api-subscription-key`. Server only. Always set `model`.

| Job | Model | Endpoint | Notes |
| --- | --- | --- | --- |
| Dictation | saaras:v4 | /speech-to-text | mode=codemix; 30 s max per REST call; keyterms up to 50; accepts webm |
| Family question | saaras:v4 | /speech-to-text | mode=translate and mode=transcribe |
| Order extraction | sarvam-105b | /v2/chat/completions | response_format json_schema, reasoning off |
| Advice translation | mayura:v1 | /translate | modern-colloquial, international numerals, 1000 chars |
| Safety-gate back-translation | sarvam-translate:v1 | /translate | formal back-translation to English; preserves numeric dose/time tokens faithfully |
| Speech | bulbul:v4-flash | /text-to-speech | pace 0.85, 2500 chars; chunk longer scripts |
| Triage | sarvam-105b-conversations | /v2/chat/completions | 32K context, no reasoning |

- Keyterms: the patient's drugs first, then: paracetamol, amoxicillin, SpO2, BD, TDS, OD, SOS, IV, saline.
- Bulbul speaker IDs look like name_language_style. Pick from the voice catalog; do not invent one.
- Cache audio by SHA-256 of model + voice + language + pace + text. Credits are limited (1,000).
- Handle 429 and 503 with a short backoff.
- A chat reply can have content = null: treat it as "no result".

## Order extraction schema
{ "drug_name": string|null, "dose": string|null, "route": string|null,
  "times": string[] (HH:MM), "food": "before"|"after"|"any"|null, "days": integer|null,
  "unclear": string[] }
System prompt: extract only what was said. Never infer a dose or duration. Put anything doubtful
in "unclear" and leave the field null. Default clock times for "twice a day" etc. come from a table
in code (OD 08:00; BD 08:00,20:00; TDS 08:00,14:00,20:00), shown to the doctor for confirmation.

## Triage schema
{ "action": "answer"|"escalate", "line_index": integer|null, "urgent": boolean }
Escalate for symptoms, dose changes, missed doses, other medicines, or any doubt.

## Day 1 live check (Dec 25, 2026; sarvamai@1.1.25)
- `bulbul:v4-flash` (`hi-IN`, `pace: 0.85`, default speaker `shubh_enhi_ads`, `wav`): PASS (1.6 s, 372 KB).
- `saaras:v4` (`codemix`, `hi-IN`, `keyterms`): PASS (0.4 s).
- `mayura:v1` (`en-IN` -> `hi-IN`, `modern-colloquial`, `numerals_format: "international"`): PASS (0.8 s). Note: `modern-colloquial` mixes English words (`Warm water`, `Doses skip`); test `formal` vs `modern-colloquial` on Day 3 for elder comprehension.
- `sarvam-105b` (`completionsV2`, `json_schema`, `reasoning_effort: null`, `temperature: 0.6`): PASS (0.4 s). Needs sharper extraction prompt/examples on Day 3 (minimal prompt returned null fields).
- `sarvam-105b-conversations` (`completionsV2`, `json_schema`): PASS (0.17 s); escalated food-timing question correctly.
