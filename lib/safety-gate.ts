export const MAYURA_MAX_CHARS = 1000;

const DIGIT_ZERO_CODEPOINTS = [
  0x0966, // Devanagari (hi, mr)
  0x09e6, // Bengali (bn)
  0x0a66, // Gurmukhi (pa)
  0x0ae6, // Gujarati (gu)
  0x0b66, // Odia (od)
  0x0be6, // Tamil (ta)
  0x0c66, // Telugu (te)
  0x0ce6, // Kannada (kn)
  0x0d66, // Malayalam (ml)
] as const;

export function normalizeNativeDigits(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    let replaced = ch;
    for (const zero of DIGIT_ZERO_CODEPOINTS) {
      if (code >= zero && code <= zero + 9) {
        replaced = String(code - zero);
        break;
      }
    }
    out += replaced;
  }
  return out;
}

const UNIT_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const TEEN_WORDS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_WORDS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const UNIT_ALT = Object.keys(UNIT_WORDS).join("|");
const TEEN_ALT = Object.keys(TEEN_WORDS).join("|");
const TENS_ALT = Object.keys(TENS_WORDS).join("|");
const SMALL_NUM_ALT = `(?:(?:${TENS_ALT})(?:[-\\s]+(?:${UNIT_ALT}))?|${TEEN_ALT}|${UNIT_ALT}|zero)`;

const COMPOUND_NUMBER_REGEX = new RegExp(
  `\\b(?:(${UNIT_ALT})\\s+thousand(?:(?:\\s+and)?\\s+(${UNIT_ALT})\\s+hundred)?(?:(?:\\s+and)?\\s+(${SMALL_NUM_ALT}))?|(${UNIT_ALT})\\s+hundred(?:(?:\\s+and)?\\s+(${SMALL_NUM_ALT}))?|(${SMALL_NUM_ALT}))\\b`,
  "gi",
);

function parseSmallNumberWord(phrase: string): number {
  const parts = phrase.toLowerCase().split(/[-\s]+/).filter(Boolean);
  let total = 0;
  for (const part of parts) {
    if (part in TENS_WORDS) total += TENS_WORDS[part];
    else if (part in TEEN_WORDS) total += TEEN_WORDS[part];
    else if (part in UNIT_WORDS) total += UNIT_WORDS[part];
  }
  return total;
}

export function normalizeThousandsSeparators(text: string): string {
  return text.replace(/(?<=\d),(?=\d{3}(?!\d))/g, "");
}

export function normalizeSimpleFractions(text: string): string {
  return text
    .replace(/\b1\s*\/\s*2\b/g, "0.5")
    .replace(/\b1\s*\/\s*4\b/g, "0.25")
    .replace(/\b3\s*\/\s*4\b/g, "0.75");
}

export function normalizeNumberWords(text: string): string {
  const lowered = text.toLowerCase();
  return lowered.replace(
    COMPOUND_NUMBER_REGEX,
    (
      _match,
      thUnit: string | undefined,
      thHunUnit: string | undefined,
      thRem: string | undefined,
      hunUnit: string | undefined,
      hunRem: string | undefined,
      small: string | undefined,
    ) => {
      if (thUnit) {
        let total = (UNIT_WORDS[thUnit] ?? 0) * 1000;
        if (thHunUnit) total += (UNIT_WORDS[thHunUnit] ?? 0) * 100;
        if (thRem) total += parseSmallNumberWord(thRem);
        return String(total);
      }
      if (hunUnit) {
        let total = (UNIT_WORDS[hunUnit] ?? 0) * 100;
        if (hunRem) total += parseSmallNumberWord(hunRem);
        return String(total);
      }
      if (small) {
        return String(parseSmallNumberWord(small));
      }
      return _match;
    },
  );
}

function normalizeForComparison(text: string): string {
  return normalizeNumberWords(
    normalizeSimpleFractions(
      normalizeThousandsSeparators(normalizeNativeDigits(text)),
    ),
  );
}

function canonicalNumberToken(raw: string): string {
  if (raw.includes(".")) {
    const parsed = Number.parseFloat(raw);
    return Number.isNaN(parsed) ? raw : String(parsed);
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? raw : String(parsed);
}

export function extractNumberMultiset(text: string): string[] {
  const normalized = normalizeForComparison(text);
  const matches = normalized.match(/\d+(?:\.\d+)?/g) ?? [];
  return matches.map(canonicalNumberToken).sort();
}

function canonicalUnit(raw: string): string {
  const unit = raw.toLowerCase();
  if (unit === "tab" || unit === "tabs" || unit === "tablets") return "tablet";
  if (unit === "cap" || unit === "caps" || unit === "capsules") return "capsule";
  if (unit === "drops") return "drop";
  if (unit === "days") return "day";
  return unit;
}

const UNIT_PAIR_REGEX =
  /(\d+(?:\.\d+)?)\s*(mcg|mg|ml|tablets?|tabs?|capsules?|caps?|drops?|days?|g|l)\b/gi;

function extractUnitPairs(text: string): string[] {
  const normalized = normalizeForComparison(text);
  const pairs: string[] = [];
  for (const match of normalized.matchAll(UNIT_PAIR_REGEX)) {
    const num = canonicalNumberToken(match[1]);
    const unit = canonicalUnit(match[2]);
    pairs.push(`${num} ${unit}`);
  }
  return pairs.sort();
}

const CLOCK_TIME_REGEX = /\b(\d{1,2}):(\d{2})(?:\s*(am|pm)\b)?/gi;

function extractClockTimes24h(text: string): string[] {
  const normalized = normalizeNativeDigits(text);
  const times: string[] = [];
  for (const match of normalized.matchAll(CLOCK_TIME_REGEX)) {
    let hour = Number.parseInt(match[1], 10);
    const minute = Number.parseInt(match[2], 10);
    const suffix = match[3]?.toLowerCase();
    if (Number.isNaN(hour) || Number.isNaN(minute) || minute > 59) continue;
    if (suffix === "am" || suffix === "pm") {
      if (hour >= 1 && hour <= 12) {
        if (suffix === "am" && hour === 12) hour = 0;
        else if (suffix === "pm" && hour !== 12) hour += 12;
      } else if (hour >= 13 && hour <= 23 && suffix === "pm") {
        // Translator may emit redundant PM on 24-hour afternoon/night times (e.g. "20:00 PM").
      } else if (hour === 0 && suffix === "am") {
        // Redundant AM on 00:xx midnight.
      } else {
        continue;
      }
    } else if (hour > 23) {
      continue;
    }
    times.push(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
  }
  return times.sort();
}

export function compareNumberMultisets(
  sourceNumbers: string[],
  backNumbers: string[],
): { missing: string[]; extra: string[] } {
  const sourceCounts = new Map<string, number>();
  const backCounts = new Map<string, number>();

  for (const num of sourceNumbers) {
    sourceCounts.set(num, (sourceCounts.get(num) ?? 0) + 1);
  }
  for (const num of backNumbers) {
    backCounts.set(num, (backCounts.get(num) ?? 0) + 1);
  }

  const missing: string[] = [];
  const extra: string[] = [];

  const allKeys = new Set([...sourceCounts.keys(), ...backCounts.keys()]);
  for (const key of Array.from(allKeys).sort()) {
    const s = sourceCounts.get(key) ?? 0;
    const b = backCounts.get(key) ?? 0;
    if (s > b) {
      for (let i = 0; i < s - b; i += 1) missing.push(key);
    } else if (b > s) {
      for (let i = 0; i < b - s; i += 1) extra.push(key);
    }
  }

  return { missing, extra };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDrugRegex(drugName: string): RegExp {
  return new RegExp(`\\b${escapeRegExp(drugName)}\\b`, "i");
}

const DRUG_FORMULATION_MODIFIERS = new Set([
  "vk",
  "xl",
  "sr",
  "er",
  "ds",
  "forte",
  "plus",
]);

function hasUnexpectedDrugModifier(
  drugName: string,
  sourceEn: string,
  backTranslation: string,
): boolean {
  const sourceModifiers = new Set<string>();
  const sourceInsensitive = new RegExp(
    `\\b${escapeRegExp(drugName)}\\s+([A-Za-z]+)\\b`,
    "gi",
  );
  for (const match of sourceEn.matchAll(sourceInsensitive)) {
    sourceModifiers.add(match[1].toLowerCase());
  }
  const candidateRegex = new RegExp(
    `\\b${escapeRegExp(drugName)}\\s+([A-Za-z]+)\\b`,
    "g",
  );
  for (const match of backTranslation.matchAll(candidateRegex)) {
    const token = match[1];
    const isSingleUpper = token.length === 1 && token >= "A" && token <= "Z";
    const isFormulation = DRUG_FORMULATION_MODIFIERS.has(token.toLowerCase());
    if ((isSingleUpper || isFormulation) && !sourceModifiers.has(token.toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function findMissingDrugNames(
  drugNames: string[],
  backTranslation: string,
): string[] {
  const missing: string[] = [];

  for (const raw of drugNames) {
    const name = raw.trim();
    if (!name) continue;
    if (!buildDrugRegex(name).test(backTranslation)) {
      missing.push(name);
    }
  }

  return missing;
}

function collectDrugUnitPairs(text: string, drugNames: string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const trimmedDrugs = drugNames.map((d) => d.trim()).filter(Boolean);
  for (const drug of trimmedDrugs) {
    map.set(drug, []);
  }
  if (trimmedDrugs.length === 0) return map;

  const segments = text.split(/\r?\n|(?<=[.!?])\s+/);
  for (const segment of segments) {
    const normalizedSeg = normalizeForComparison(segment);
    const drugPositions: Array<{ drug: string; index: number }> = [];
    for (const drug of trimmedDrugs) {
      const regex = new RegExp(`\\b${escapeRegExp(drug)}\\b`, "gi");
      for (const match of regexMatchAll(normalizedSeg, regex)) {
        drugPositions.push({ drug, index: match.index ?? 0 });
      }
    }
    if (drugPositions.length === 0) continue;
    drugPositions.sort((a, b) => a.index - b.index);

    for (const match of normalizedSeg.matchAll(UNIT_PAIR_REGEX)) {
      const pairIndex = match.index ?? 0;
      const pair = `${canonicalNumberToken(match[1])} ${canonicalUnit(match[2])}`;
      let assigned = drugPositions[0].drug;
      for (const pos of drugPositions) {
        if (pos.index <= pairIndex) assigned = pos.drug;
        else break;
      }
      map.get(assigned)?.push(pair);
    }
  }

  for (const [drug, pairs] of map) {
    map.set(drug, pairs.sort());
  }
  return map;
}

function regexMatchAll(text: string, regex: RegExp): RegExpMatchArray[] {
  return Array.from(text.matchAll(regex));
}

const NEGATION_PATTERN =
  /\b(?:do not|don't|cannot|can't|won't|shouldn't|mustn't|doesn't|isn't|not|no|never|avoid|stop|without)\b/gi;

const NEGATION_CANONICAL: Record<string, string> = {
  "don't": "do not",
  cannot: "can not",
  "can't": "can not",
  "won't": "will not",
  "shouldn't": "should not",
  "mustn't": "must not",
  "doesn't": "does not",
  "isn't": "is not",
};

function canonicalNegation(term: string): string {
  const lowered = term.toLowerCase();
  return NEGATION_CANONICAL[lowered] ?? lowered;
}

export function findNegations(text: string): string[] {
  const matches = text.match(NEGATION_PATTERN) ?? [];
  return Array.from(new Set(matches.map((m) => m.toLowerCase())));
}

export interface SafetyGateResult {
  ok: boolean;
  missingNumbers: string[];
  extraNumbers: string[];
  missingDrugs: string[];
  negationsInSource: string[];
  negationsInBackTranslation: string[];
  missingNegations: string[];
  extraNegations: string[];
  unitMismatches: string[];
  doseDrugMismatches: string[];
  timeMismatches: string[];
  sourceNumbers: string[];
  backTranslationNumbers: string[];
}

export function runSafetyGate(input: {
  sourceEn: string;
  backTranslation: string;
  drugNames: string[];
}): SafetyGateResult {
  const sourceNumbers = extractNumberMultiset(input.sourceEn);
  const backTranslationNumbers = extractNumberMultiset(input.backTranslation);
  const { missing: missingNumbers, extra: extraNumbers } = compareNumberMultisets(
    sourceNumbers,
    backTranslationNumbers,
  );

  const missingDrugs = findMissingDrugNames(input.drugNames, input.backTranslation);
  for (const raw of input.drugNames) {
    const name = raw.trim();
    if (!name || missingDrugs.includes(name)) continue;
    if (hasUnexpectedDrugModifier(name, input.sourceEn, input.backTranslation)) {
      missingDrugs.push(name);
    }
  }

  const negationsInSource = findNegations(input.sourceEn);
  const negationsInBackTranslation = findNegations(input.backTranslation);
  const sourceNegationCanonical = new Set(
    negationsInSource.map(canonicalNegation),
  );
  const backNegationCanonical = new Set(
    negationsInBackTranslation.map(canonicalNegation),
  );
  const missingNegations = negationsInSource.filter(
    (neg) => !backNegationCanonical.has(canonicalNegation(neg)),
  );
  const extraNegations = negationsInBackTranslation.filter(
    (neg) => !sourceNegationCanonical.has(canonicalNegation(neg)),
  );

  const sourceUnitPairs = extractUnitPairs(input.sourceEn);
  const backUnitPairs = extractUnitPairs(input.backTranslation);
  const unitDiff = compareNumberMultisets(sourceUnitPairs, backUnitPairs);
  const unitMismatches = [
    ...unitDiff.missing.map((pair) => `missing: ${pair}`),
    ...unitDiff.extra.map((pair) => `extra: ${pair}`),
  ];

  const doseDrugMismatches: string[] = [];
  const sourceDrugPairs = collectDrugUnitPairs(input.sourceEn, input.drugNames);
  const backDrugPairs = collectDrugUnitPairs(input.backTranslation, input.drugNames);
  for (const [drug, expectedPairs] of sourceDrugPairs) {
    if (missingDrugs.includes(drug)) continue;
    const actualPairs = backDrugPairs.get(drug) ?? [];
    const diff = compareNumberMultisets(expectedPairs, actualPairs);
    if (diff.missing.length > 0 || diff.extra.length > 0) {
      doseDrugMismatches.push(
        `${drug}: missing [${diff.missing.join(", ")}], extra [${diff.extra.join(", ")}]`,
      );
    }
  }

  const sourceTimes = extractClockTimes24h(input.sourceEn);
  const backTimes = extractClockTimes24h(input.backTranslation);
  const timeDiff = compareNumberMultisets(sourceTimes, backTimes);
  const timeMismatches = [
    ...timeDiff.missing.map((t) => `missing: ${t}`),
    ...timeDiff.extra.map((t) => `extra: ${t}`),
  ];

  const ok =
    missingNumbers.length === 0 &&
    extraNumbers.length === 0 &&
    missingDrugs.length === 0 &&
    missingNegations.length === 0 &&
    extraNegations.length === 0 &&
    unitMismatches.length === 0 &&
    doseDrugMismatches.length === 0 &&
    timeMismatches.length === 0;

  return {
    ok,
    missingNumbers,
    extraNumbers,
    missingDrugs,
    negationsInSource,
    negationsInBackTranslation,
    missingNegations,
    extraNegations,
    unitMismatches,
    doseDrugMismatches,
    timeMismatches,
    sourceNumbers,
    backTranslationNumbers,
  };
}

/**
 * Splits a multi-line script into chunks <= maxChars (default 1000 for Mayura API limit).
 * Packs whole lines together first; splits oversized single lines on spaces.
 */
export function chunkTextForMayura(
  text: string,
  maxChars: number = MAYURA_MAX_CHARS,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const lines = trimmed.split(/\r?\n/);
  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    if (current) {
      chunks.push(current);
      current = "";
    }
  };

  for (const line of lines) {
    if (line.length <= maxChars) {
      const candidate = current ? `${current}\n${line}` : line;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        pushCurrent();
        current = line;
      }
      continue;
    }

    // Oversized single line: break on whitespace.
    pushCurrent();
    let wordBuf = "";
    for (const word of line.split(/\s+/)) {
      if (!word) continue;
      if (word.length > maxChars) {
        if (wordBuf) {
          chunks.push(wordBuf);
          wordBuf = "";
        }
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
        continue;
      }
      const next = wordBuf ? `${wordBuf} ${word}` : word;
      if (next.length <= maxChars) {
        wordBuf = next;
      } else {
        chunks.push(wordBuf);
        wordBuf = word;
      }
    }
    if (wordBuf) chunks.push(wordBuf);
  }

  pushCurrent();
  return chunks;
}

export function canPublishInstruction(input: {
  checksOk: boolean;
  status: string;
  ordersChangedAfterDraft: boolean;
}): { allowed: boolean; reason: string | null } {
  if (input.status === "stale" || input.ordersChangedAfterDraft) {
    return {
      allowed: false,
      reason: "Orders changed after this draft was generated. Create a new draft first.",
    };
  }
  if (input.status !== "draft") {
    return {
      allowed: false,
      reason: `Instruction status is "${input.status}" and cannot be published.`,
    };
  }
  if (!input.checksOk) {
    return {
      allowed: false,
      reason: "Safety gate check failed. Resolve missing or altered values before publishing.",
    };
  }
  return { allowed: true, reason: null };
}

export function canFamilyViewInstruction(input: {
  status: string;
  approvedBy: string | null | undefined;
  checksOk: boolean;
}): boolean {
  return input.status === "approved" && Boolean(input.approvedBy) && input.checksOk;
}

/**
 * Demo-mode tamper helper: alters the first integer found in text (e.g. 500 -> 510)
 * so judges can watch the safety gate block publishing.
 */
export function tamperFirstNumber(text: string): string {
  return text.replace(/\d+/, (match) => {
    const n = Number.parseInt(match, 10);
    if (Number.isNaN(n)) return match;
    return String(n === 0 ? 1 : n + 10);
  });
}
