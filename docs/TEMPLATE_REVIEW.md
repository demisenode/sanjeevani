# Template Review Ledger (Native-Speaker Check Required)

Per `.agents/skills/dose-safety-gate/SKILL.md`, every non-English fixed template string used in patient-facing text or audio must be reviewed by a native speaker before clinical use.

Prototype status: **unverified drafts for hackathon demo only.**

## `hi-IN` (`lib/templates/hi-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `आज की दवाइयों का समय` | Needs native review |
| `food.before` | `खाना खाने से पहले` | Needs native review |
| `food.after` | `खाना खाने के बाद` | Needs native review |
| `food.any` | `खाने के साथ या बिना` | Needs native review |
| `route.oral` | `मुंह से` | Needs native review |
| `route.iv` | `नस में (IV)` | Needs native review |
| `route.im` | `इंजेक्शन से (IM)` | Needs native review |
| `route.sc` | `त्वचा के नीचे (SC)` | Needs native review |
| `route.topical` | `त्वचा पर` | Needs native review |
| `route.inhaled` | `सांस के द्वारा` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, समय ${times} बजे, ${days} दिन तक दें।` | Needs native review |

## `ta-IN` (`lib/templates/ta-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `இன்றைய மருந்து அட்டவணை` | Needs native review |
| `food.before` | `உணவுக்கு முன்` | Needs native review |
| `food.after` | `உணவுக்குப் பின்` | Needs native review |
| `food.any` | `உணவுடன் அல்லது உணவின்றி` | Needs native review |
| `route.oral` | `வாய் வழியாக` | Needs native review |
| `route.iv` | `நரம்பு வழியாக (IV)` | Needs native review |
| `route.im` | `ஊசி வழியாக (IM)` | Needs native review |
| `route.sc` | `தோலுக்கு அடியில் (SC)` | Needs native review |
| `route.topical` | `தோலின் மேல்` | Needs native review |
| `route.inhaled` | `மூச்சு வழியாக` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, நேரம் ${times}, ${days} நாட்களுக்கு கொடுக்கவும்.` | Needs native review |

## Remaining 8 Bulbul languages
`bn-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `te-IN` currently fall back to the deterministic `en-IN` dose template until native-reviewed templates are added. No language model writes doses, drug names, times, or durations in any language.
