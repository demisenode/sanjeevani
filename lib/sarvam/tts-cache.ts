import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BEDSIDE_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  type SupportedLanguage,
} from "@/lib/constants";
import { synthesizeSpeechWav } from "@/lib/sarvam/client";
import { recordAiUsageEvent } from "@/lib/sarvam/telemetry";
import {
  TTS_DEFAULT_PACE,
  TTS_DEFAULT_VOICE,
  TTS_MODEL,
  computeTtsCacheKey,
  ttsCachePath,
} from "@/lib/sarvam/tts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface GetOrCreateTtsInput {
  text: string;
  language: SupportedLanguage;
  pace?: number;
  supabase?: SupabaseClient;
  prefix?: string;
}

export interface GetOrCreateTtsResult {
  storagePath: string;
  signedUrl: string | null;
  cached: boolean;
  warning?: string;
}

export async function getOrCreateTtsSignedUrl(
  input: GetOrCreateTtsInput,
): Promise<GetOrCreateTtsResult> {
  const pace = input.pace ?? TTS_DEFAULT_PACE;
  const hash = computeTtsCacheKey({
    model: TTS_MODEL,
    voice: TTS_DEFAULT_VOICE,
    language: input.language,
    pace,
    text: input.text,
  });
  const storagePath = input.prefix
    ? `${input.prefix}/${hash}.wav`
    : ttsCachePath(hash);

  const admin = input.supabase ?? createSupabaseAdminClient();
  const bucket = admin.storage.from(BEDSIDE_BUCKET);

  // Try signing first to avoid an extra storage.list() round-trip on cache hits.
  const { data: existing, error: existingError } = await bucket.createSignedUrl(
    storagePath,
    SIGNED_URL_TTL_SECONDS,
  );
  if (!existingError && existing?.signedUrl) {
    void recordAiUsageEvent({
      model: TTS_MODEL,
      feature: "tts",
      status: "ok",
      latencyMs: 0,
      cached: true,
    });
    return { storagePath, signedUrl: existing.signedUrl, cached: true };
  }

  const wavBuffer = await synthesizeSpeechWav({
    text: input.text,
    languageCode: input.language,
    pace,
  });

  const { error: uploadError } = await bucket.upload(storagePath, wavBuffer, {
    contentType: "audio/wav",
    upsert: true,
  });
  if (uploadError) {
    throw new Error(`Could not store bedside audio: ${uploadError.message}`);
  }

  const { data: signed, error: signedError } = await bucket.createSignedUrl(
    storagePath,
    SIGNED_URL_TTL_SECONDS,
  );

  return {
    storagePath,
    signedUrl: signed?.signedUrl ?? null,
    cached: false,
    ...(signedError ? { warning: signedError.message } : {}),
  };
}
