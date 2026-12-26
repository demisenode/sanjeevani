export interface HighlightSegment {
  text: string;
  isNegation: boolean;
}

const ENGLISH_NEGATION_TOKENS = new Set([
  "not",
  "no",
  "never",
  "avoid",
  "stop",
  "without",
  "cannot",
  "can't",
  "don't",
  "won't",
  "shouldn't",
  "mustn't",
  "doesn't",
  "isn't",
]);

const INDIC_NEGATION_TOKENS = new Set([
  // Hindi / Marathi (whole space/punctuation-delimited tokens — never split matras)
  "न",
  "नहीं",
  "मत",
  "नाही",
  "नको",
  // Tamil
  "வேண்டாம்",
  "கூடாது",
  "இல்லை",
]);

// Split strictly on whitespace and common Latin/Indic punctuation so combining marks and contractions (don't/can't) stay intact.
const TOKEN_SPLIT_REGEX = /(\s+|[,.;:!?।॥"()\[\]{}\-–—]+)/;

/**
 * Splits text into plain and negation-highlighted segments without splitting
 * Unicode grapheme clusters or Devanagari/Tamil combining matras.
 */
export function splitNegationSegments(text: string): HighlightSegment[] {
  if (!text) return [];
  const rawParts = text.split(TOKEN_SPLIT_REGEX).filter((part) => part.length > 0);
  const segments: HighlightSegment[] = [];

  for (let i = 0; i < rawParts.length; i += 1) {
    const part = rawParts[i];
    const lower = part.toLowerCase();

    // Detect two-word English phrase "do not" across single whitespace separator.
    if (
      lower === "do" &&
      i + 2 < rawParts.length &&
      /^\s+$/.test(rawParts[i + 1]) &&
      rawParts[i + 2].toLowerCase() === "not"
    ) {
      segments.push({ text: `${part}${rawParts[i + 1]}${rawParts[i + 2]}`, isNegation: true });
      i += 2;
      continue;
    }

    const isNegation = ENGLISH_NEGATION_TOKENS.has(lower) || INDIC_NEGATION_TOKENS.has(part);
    const prev = segments[segments.length - 1];
    if (prev && prev.isNegation === isNegation) {
      prev.text += part;
    } else {
      segments.push({ text: part, isNegation });
    }
  }

  return segments;
}
