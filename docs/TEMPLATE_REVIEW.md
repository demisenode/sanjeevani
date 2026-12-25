# Template Review Ledger (Native-Speaker Check Required)

Per `.agents/skills/dose-safety-gate/SKILL.md`, every non-English fixed template string used in patient-facing text or audio must be reviewed by a native speaker before clinical use.

Prototype status: **unverified drafts for hackathon demo only.** All 11 Bulbul languages now have a fixed deterministic template in `lib/templates/`. Dose, drug, time, and duration values still come only from confirmed database fields; no model generates or alters them.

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

## `bn-IN` (`lib/templates/bn-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `আজকের ওষুধের সময়সূচি` | Needs native review |
| `food.before` | `খাবারের আগে` | Needs native review |
| `food.after` | `খাবারের পরে` | Needs native review |
| `food.any` | `খাবারের সাথে বা ছাড়া` | Needs native review |
| `route.oral` | `মুখে` | Needs native review |
| `route.iv` | `শিরায় (IV)` | Needs native review |
| `route.im` | `ইঞ্জেকশনে (IM)` | Needs native review |
| `route.sc` | `ত্বকের নিচে (SC)` | Needs native review |
| `route.topical` | `ত্বকে` | Needs native review |
| `route.inhaled` | `শ্বাসের মাধ্যমে` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, সময় ${times}, ${days} দিনের জন্য দিন।` | Needs native review |

## `gu-IN` (`lib/templates/gu-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `આજનું દવાનું સમયપત્રક` | Needs native review |
| `food.before` | `ભોજન પહેલાં` | Needs native review |
| `food.after` | `ભોજન પછી` | Needs native review |
| `food.any` | `ભોજન સાથે અથવા વગર` | Needs native review |
| `route.oral` | `મોઢેથી` | Needs native review |
| `route.iv` | `નસમાં (IV)` | Needs native review |
| `route.im` | `ઇન્જેક્શનથી (IM)` | Needs native review |
| `route.sc` | `ત્વચાની નીચે (SC)` | Needs native review |
| `route.topical` | `ત્વચા પર` | Needs native review |
| `route.inhaled` | `શ્વાસ દ્વારા` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, સમય ${times} વાગ્યે, ${days} દિવસ સુધી આપો.` | Needs native review |

## `kn-IN` (`lib/templates/kn-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `ಇಂದಿನ ಔಷಧ ವೇಳಾಪಟ್ಟಿ` | Needs native review |
| `food.before` | `ಊಟಕ್ಕೂ ಮುನ್ನ` | Needs native review |
| `food.after` | `ಊಟದ ನಂತರ` | Needs native review |
| `food.any` | `ಊಟದೊಂದಿಗೆ ಅಥವಾ ಇಲ್ಲದೆ` | Needs native review |
| `route.oral` | `ಬಾಯಿಯ ಮೂಲಕ` | Needs native review |
| `route.iv` | `ಅಭಿಧಮನಿಯ ಮೂಲಕ (IV)` | Needs native review |
| `route.im` | `ಚುಚ್ಚುಮದ್ದಿನ ಮೂಲಕ (IM)` | Needs native review |
| `route.sc` | `ಚರ್ಮದ ಕೆಳಗೆ (SC)` | Needs native review |
| `route.topical` | `ಚರ್ಮದ ಮೇಲೆ` | Needs native review |
| `route.inhaled` | `ಉಸಿರಿನ ಮೂಲಕ` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, ಸಮಯ ${times} ಗಂಟೆಗೆ, ${days} ದಿನಗಳವರೆಗೆ ನೀಡಿ.` | Needs native review |

## `ml-IN` (`lib/templates/ml-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `ഇന്നത്തെ മരുന്ന് സമയക്രമം` | Needs native review |
| `food.before` | `ഭക്ഷണത്തിന് മുമ്പ്` | Needs native review |
| `food.after` | `ഭക്ഷണത്തിന് ശേഷം` | Needs native review |
| `food.any` | `ഭക്ഷണത്തോടൊപ്പം അല്ലെങ്കിൽ ഇല്ലാതെ` | Needs native review |
| `route.oral` | `വായിലൂടെ` | Needs native review |
| `route.iv` | `സിരയിലൂടെ (IV)` | Needs native review |
| `route.im` | `കുത്തിവയ്പ്പിലൂടെ (IM)` | Needs native review |
| `route.sc` | `തൊലിക്കടിയിൽ (SC)` | Needs native review |
| `route.topical` | `തൊലിയിൽ` | Needs native review |
| `route.inhaled` | `ശ്വാസത്തിലൂടെ` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, സമയം ${times}, ${days} ദിവസത്തേക്ക് നൽകുക.` | Needs native review |

## `mr-IN` (`lib/templates/mr-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `आजच्या औषधांचे वेळापत्रक` | Needs native review |
| `food.before` | `जेवणापूर्वी` | Needs native review |
| `food.after` | `जेवणानंतर` | Needs native review |
| `food.any` | `जेवणासोबत किंवा त्याशिवाय` | Needs native review |
| `route.oral` | `तोंडाने` | Needs native review |
| `route.iv` | `नसेतून (IV)` | Needs native review |
| `route.im` | `इंजेक्शनने (IM)` | Needs native review |
| `route.sc` | `त्वचेखाली (SC)` | Needs native review |
| `route.topical` | `त्वचेवर` | Needs native review |
| `route.inhaled` | `श्वासाद्वारे` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, वेळ ${times} वाजता, ${days} दिवसांसाठी द्या.` | Needs native review |

## `od-IN` (`lib/templates/od-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `ଆଜିର ଔଷଧ ସମୟସୂଚୀ` | Needs native review |
| `food.before` | `ଖାଇବା ପୂର୍ବରୁ` | Needs native review |
| `food.after` | `ଖାଇବା ପରେ` | Needs native review |
| `food.any` | `ଖାଇବା ସହିତ କିମ୍ବା ବିନା` | Needs native review |
| `route.oral` | `ପାଟିରେ` | Needs native review |
| `route.iv` | `ଶିରାରେ (IV)` | Needs native review |
| `route.im` | `ଇଞ୍ଜେକସନ ଦ୍ୱାରା (IM)` | Needs native review |
| `route.sc` | `ଚର୍ମ ତଳେ (SC)` | Needs native review |
| `route.topical` | `ଚର୍ମରେ` | Needs native review |
| `route.inhaled` | `ନିଶ୍ୱାସ ଦ୍ୱାରା` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, ସମୟ ${times}, ${days} ଦିନ ପାଇଁ ଦିଅନ୍ତୁ।` | Needs native review |

## `pa-IN` (`lib/templates/pa-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `ਅੱਜ ਦੀ ਦਵਾਈ ਸਮਾਂ-ਸੂਚੀ` | Needs native review |
| `food.before` | `ਖਾਣੇ ਤੋਂ ਪਹਿਲਾਂ` | Needs native review |
| `food.after` | `ਖਾਣੇ ਤੋਂ ਬਾਅਦ` | Needs native review |
| `food.any` | `ਖਾਣੇ ਨਾਲ ਜਾਂ ਬਿਨਾਂ` | Needs native review |
| `route.oral` | `ਮੂੰਹ ਰਾਹੀਂ` | Needs native review |
| `route.iv` | `ਨਸ ਰਾਹੀਂ (IV)` | Needs native review |
| `route.im` | `ਟੀਕੇ ਰਾਹੀਂ (IM)` | Needs native review |
| `route.sc` | `ਚਮੜੀ ਦੇ ਹੇਠਾਂ (SC)` | Needs native review |
| `route.topical` | `ਚਮੜੀ ਉੱਤੇ` | Needs native review |
| `route.inhaled` | `ਸਾਹ ਰਾਹੀਂ` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, ਸਮਾਂ ${times} ਵਜੇ, ${days} ਦਿਨਾਂ ਲਈ ਦਿਓ।` | Needs native review |

## `te-IN` (`lib/templates/te-IN.ts`)
| Key | Current draft string | Status |
| --- | --- | --- |
| `heading` | `నేటి మందుల సమయ పట్టిక` | Needs native review |
| `food.before` | `భోజనానికి ముందు` | Needs native review |
| `food.after` | `భోజనం తర్వాత` | Needs native review |
| `food.any` | `భోజనంతో పాటు లేదా లేకుండా` | Needs native review |
| `route.oral` | `నోటి ద్వారా` | Needs native review |
| `route.iv` | `సిర ద్వారా (IV)` | Needs native review |
| `route.im` | `ఇంజెక్షన్ ద్వారా (IM)` | Needs native review |
| `route.sc` | `చర్మం కింద (SC)` | Needs native review |
| `route.topical` | `చర్మంపై` | Needs native review |
| `route.inhaled` | `శ్వాస ద్వారా` | Needs native review |
| `doseLine` | `${drug_name} ${dose} ${route}, ${food}, సమయం ${times} గంటలకు, ${days} రోజుల పాటు ఇవ్వండి.` | Needs native review |

## Phase 4A Additions — Native-Speaker Review Required (`dose-safety-gate` rule 5)

All 11 template files were consolidated into `lib/templates/index.ts`. The following new/changed strings are **unverified drafts** and require native-speaker review before clinical use:

| Scope | Language | Added / changed string | Status |
| --- | --- | --- | --- |
| Clock word | `bn-IN` | `সময় ${times} টায়,` (added `টায়`) | Needs native review |
| Clock word | `ml-IN` | `സമയം ${times} മണിക്ക്,` (added `മണിക്ക്`) | Needs native review |
| Clock word | `od-IN` | `ସମୟ ${times} ଟାରେ,` (added `ଟାରେ`) | Needs native review |
| Clock word | `ta-IN` | `நேரம் ${times} மணிக்கு,` (added `மணிக்கு`) | Needs native review |
| Singular `dayOne` | `kn-IN` | `ದಿನದವರೆಗೆ` (plural: `ದಿನಗಳವರೆಗೆ`) | Needs native review |
| Singular `dayOne` | `mr-IN` | `दिवसासाठी` (plural: `दिवसांसाठी`) | Needs native review |
| Singular `dayOne` | `pa-IN` | `ਦਿਨ ਲਈ` (plural: `ਦਿਨਾਂ ਲਈ`) | Needs native review |
| Singular `dayOne` | `ta-IN` | `நாளுக்கு` (plural: `நாட்களுக்கு`) | Needs native review |
| Singular `dayOne` | `te-IN` | `రోజు పాటు` (plural: `రోజుల పాటు`) | Needs native review |
| Invariant `dayOne === dayOther` | `bn-IN`, `gu-IN`, `hi-IN`, `ml-IN`, `od-IN` | `দিনের জন্য`, `દિવસ સુધી`, `दिन तक`, `ദിവസത്തേക്ക്`, `ଦିନ ପାଇଁ` | Needs native review |

## Time-of-Day Labels (`dose-safety-gate` rule 5, Issue #31)

Added deterministic day-period labels (`04:00-11:59` morning, `12:00-15:59` afternoon, `16:00-19:59` evening, `20:00-03:59` night) before each 24-hour `HH:MM` clock time so TTS audio clearly distinguishes morning vs night doses. All non-English labels are **unverified drafts** requiring native-speaker review before clinical use:

| Language | `morning` | `afternoon` | `evening` | `night` | Status |
| --- | --- | --- | --- | --- | --- |
| `hi-IN` | `सुबह` | `दोपहर` | `शाम` | `रात` | Needs native review |
| `bn-IN` | `সকাল` | `দুপুর` | `সন্ধ্যা` | `রাত` | Needs native review |
| `gu-IN` | `સવારે` | `બપોરે` | `સાંજે` | `રાત્રે` | Needs native review |
| `kn-IN` | `ಬೆಳಿಗ್ಗೆ` | `ಮಧ್ಯಾಹ್ನ` | `ಸಂಜೆ` | `ರಾತ್ರಿ` | Needs native review |
| `ml-IN` | `രാവിലെ` | `ഉച്ചയ്ക്ക്` | `വൈകുന്നേരം` | `രാത്രി` | Needs native review |
| `mr-IN` | `सकाळी` | `दुपारी` | `संध्याकाळी` | `रात्री` | Needs native review |
| `od-IN` | `ସକାଳ` | `ମଧ୍ୟାହ୍ନ` | `ସନ୍ଧ୍ୟା` | `ରାତି` | Needs native review |
| `pa-IN` | `ਸਵੇਰੇ` | `ਦੁਪਹਿਰ` | `ਸ਼ਾਮ` | `ਰਾਤ` | Needs native review |
| `ta-IN` | `காலை` | `மதியம்` | `மாலை` | `இரவு` | Needs native review |
| `te-IN` | `ఉదయం` | `మధ్యాహ్నం` | `సాయంత్రం` | `రాత్రి` | Needs native review |
