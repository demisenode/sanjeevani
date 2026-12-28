import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { cacheGet, cacheSet } from "@/lib/redis";
import {
  SARVAM_EMBED_DOCUMENT_PREFIX,
  SARVAM_EMBED_QUERY_PREFIX,
  createEmbeddings,
  rankBySimilarity,
} from "@/lib/sarvam/embeddings";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const searchSchema = z.object({
  query: z.string().trim().min(2, "Enter at least 2 characters.").max(300),
  limit: z.number().int().min(1).max(25).optional().default(10),
});

function embedCacheKey(text: string): string {
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 24);
  return `sanjeevani:emb:v1:${hash}`;
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["receptionist", "admin"],
    "Reception access required for query search.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, searchSchema);
  if (parsed.error) return parsed.error;

  const { query, limit } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data: rows, error } = await supabase
    .from("reception_queries")
    .select("id, category, status, note, caller_name, created_at")
    .order("created_at", { ascending: false })
    .limit(60);

  if (error) {
    return safeRpcErrorResponse(error, "Could not load queries.", "reception/queries/search");
  }

  const candidates = rows ?? [];
  if (candidates.length === 0) {
    return NextResponse.json({ matches: [] });
  }

  try {
    const queryKey = embedCacheKey(`${SARVAM_EMBED_QUERY_PREFIX}${query.toLowerCase()}`);
    let queryVector = await cacheGet<number[]>(queryKey);
    if (!queryVector) {
      const [vec] = await createEmbeddings([`${SARVAM_EMBED_QUERY_PREFIX}${query}`]);
      if (!vec) {
        return NextResponse.json(
          { error: "Sarvam embeddings returned no vector. Use keyword search instead." },
          { status: 502 },
        );
      }
      queryVector = vec;
      await cacheSet(queryKey, queryVector, 600);
    }

    const docVectors: (number[] | null)[] = await Promise.all(
      candidates.map((row) =>
        cacheGet<number[]>(
          embedCacheKey(`${SARVAM_EMBED_DOCUMENT_PREFIX}${row.category}: ${row.note}`),
        ),
      ),
    );

    const missingIndices: number[] = [];
    const missingTexts: string[] = [];
    docVectors.forEach((vec, idx) => {
      if (!vec) {
        missingIndices.push(idx);
        missingTexts.push(
          `${SARVAM_EMBED_DOCUMENT_PREFIX}${candidates[idx]!.category}: ${candidates[idx]!.note}`,
        );
      }
    });

    if (missingTexts.length > 0) {
      const fresh = await createEmbeddings(missingTexts);
      await Promise.all(
        missingIndices.map(async (origIdx, i) => {
          const vec = fresh[i];
          if (!vec) return;
          docVectors[origIdx] = vec;
          await cacheSet(
            embedCacheKey(
              `${SARVAM_EMBED_DOCUMENT_PREFIX}${candidates[origIdx]!.category}: ${candidates[origIdx]!.note}`,
            ),
            vec,
            3600,
          );
        }),
      );
    }

    const validCandidates: typeof candidates = [];
    const validVectors: number[][] = [];
    candidates.forEach((row, idx) => {
      const vec = docVectors[idx];
      if (vec) {
        validCandidates.push(row);
        validVectors.push(vec);
      }
    });

    const ranked = rankBySimilarity(queryVector, validCandidates, validVectors, limit, 0.2);
    return NextResponse.json({
      matches: ranked.map(({ item, score }) => ({
        id: item.id,
        score: Number(score.toFixed(3)),
      })),
    });
  } catch (err) {
    console.error("[reception/queries/search] embeddings error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Semantic search unavailable right now. Use keyword search instead." },
      { status: 502 },
    );
  }
}
