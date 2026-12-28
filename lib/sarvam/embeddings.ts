import "server-only";

import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { withAiTelemetry } from "@/lib/sarvam/telemetry";

export const SARVAM_EMBEDDINGS_MODEL = "embeddinggemma-2";
export const SARVAM_EMBED_QUERY_PREFIX = "task: search result | query: ";
export const SARVAM_EMBED_DOCUMENT_PREFIX = "title: none | text: ";
const SARVAM_EMBEDDINGS_URL = "https://api.sarvam.ai/v2/embeddings";

const embeddingResponseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      embedding: z.array(z.number()),
    }),
  ),
});

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function createEmbeddings(
  inputs: string[],
  model: string = SARVAM_EMBEDDINGS_MODEL,
): Promise<number[][]> {
  if (inputs.length === 0) return [];
  const { SARVAM_API_KEY } = getServerEnv();

  return withAiTelemetry(model, "token_factory_embeddings", async () => {
    const response = await fetch(SARVAM_EMBEDDINGS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SARVAM_API_KEY}`,
        "api-subscription-key": SARVAM_API_KEY,
      },
      body: JSON.stringify({ model, input: inputs }),
    });

    if (!response.ok) {
      const err = new Error(`Sarvam embeddings failed with HTTP ${response.status}.`);
      (err as { statusCode?: number }).statusCode = response.status;
      throw err;
    }

    const raw = (await response.json()) as unknown;
    const parsed = embeddingResponseSchema.parse(raw);
    return parsed.data
      .slice()
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  });
}

export interface RankedSemanticMatch<T> {
  item: T;
  score: number;
}

export function rankBySimilarity<T>(
  queryVector: readonly number[],
  items: readonly T[],
  vectors: readonly (readonly number[])[],
  limit = 10,
  minScore = 0.25,
): RankedSemanticMatch<T>[] {
  const scored: RankedSemanticMatch<T>[] = [];
  const count = Math.min(items.length, vectors.length);
  for (let i = 0; i < count; i++) {
    const score = cosineSimilarity(queryVector, vectors[i]!);
    if (score >= minScore) {
      scored.push({ item: items[i]!, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit));
}
