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

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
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
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

export function normalizeNumberWords(text: string): string {
  const lowered = text.toLowerCase();
  // Replace simple "<n> hundred" (e.g. "five hundred" -> "500") before single words.
  const withHundreds = lowered.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine)\s+hundred\b/g,
    (_, unit: string) => String((NUMBER_WORDS[unit] ?? 0) * 100),
  );
  return withHundreds.replace(
    /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g,
    (word) => String(NUMBER_WORDS[word] ?? word),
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
  const normalized = normalizeNumberWords(normalizeNativeDigits(text));
  const matches = normalized.match(/\d+(?:\.\d+)?/g) ?? [];
  return matches.map(canonicalNumberToken).sort();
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

export function findMissingDrugNames(
  drugNames: string[],
  backTranslation: string,
): string[] {
  const haystack = backTranslation.toLowerCase();
  const missing: string[] = [];

  for (const raw of drugNames) {
    const name = raw.trim();
    if (!name) continue;
    if (!haystack.includes(name.toLowerCase())) {
      missing.push(name);
    }
  }

  return missing;
}

const NEGATION_PATTERN = /\b(do not|don't|not|no|never|avoid|stop)\b/gi;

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
  const negationsInSource = findNegations(input.sourceEn);
  const negationsInBackTranslation = findNegations(input.backTranslation);

  const ok =
    missingNumbers.length === 0 &&
    extraNumbers.length === 0 &&
    missingDrugs.length === 0;

  return {
    ok,
    missingNumbers,
    extraNumbers,
    missingDrugs,
    negationsInSource,
    negationsInBackTranslation,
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
