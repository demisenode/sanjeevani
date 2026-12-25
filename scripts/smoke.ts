import { createClient } from "@supabase/supabase-js";
import { SarvamAIClient } from "sarvamai";
import { z } from "zod";
import { BEDSIDE_BUCKET, DAY1_SMOKE_AUDIO_PATH } from "../lib/constants";

try {
  process.loadEnvFile(".env.local");
} catch {
  // Env vars may already be set in the shell.
}

const envSchema = z.object({
  SARVAM_API_KEY: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
});

async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    console.log(`[PASS] ${label} (${Date.now() - start}ms)`);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[FAIL] ${label} (${Date.now() - start}ms): ${message.slice(0, 300)}`);
    throw err;
  }
}

async function main() {
  const env = envSchema.parse({
    SARVAM_API_KEY: process.env.SARVAM_API_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  });

  const sarvam = new SarvamAIClient({ apiSubscriptionKey: env.SARVAM_API_KEY });

  // 1. TTS (bulbul:v4-flash, hi-IN, pace 0.85)
  const hindiSample =
    "पैरासिटामोल 500 mg खाना खाने के बाद सुबह 08:00 बजे और रात 08:00 बजे दें।";
  const tts = await timed("TTS bulbul:v4-flash (hi-IN, pace 0.85)", () =>
    sarvam.textToSpeech.convert({
      model: "bulbul:v4-flash",
      text: hindiSample,
      language_code: "hi-IN",
      pace: 0.85,
      output_audio_codec: "wav",
    }),
  );

  const audioBase64 = tts.audios?.[0];
  if (!audioBase64) throw new Error("TTS returned no audio.");
  const wavBuffer = Buffer.from(audioBase64, "base64");
  console.log(`  audio bytes: ${wavBuffer.byteLength}`);

  // Upload to private bucket bedside-audio for Day 1 playback check
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await timed(`Upload ${BEDSIDE_BUCKET}/${DAY1_SMOKE_AUDIO_PATH}`, async () => {
    const { error } = await admin.storage
      .from(BEDSIDE_BUCKET)
      .upload(DAY1_SMOKE_AUDIO_PATH, wavBuffer, {
        contentType: "audio/wav",
        upsert: true,
      });
    if (error) throw error;
  });

  // 2. STT (saaras:v4, codemix) reusing the generated WAV buffer
  const audioFile = new File([wavBuffer], "smoke-hi.wav", { type: "audio/wav" });
  const stt = await timed("STT saaras:v4 (codemix)", () =>
    sarvam.speechToText.transcribe({
      file: audioFile,
      model: "saaras:v4",
      mode: "codemix",
      language_code: "hi-IN",
      keyterms: ["paracetamol", "amoxicillin", "SpO2", "BD", "TDS", "OD"],
    }),
  );
  console.log(`  transcript: ${stt.transcript}`);

  // 3. Translate (mayura:v1, modern-colloquial, international numerals)
  const translated = await timed("Translate mayura:v1 (en-IN -> hi-IN)", () =>
    sarvam.text.translate({
      model: "mayura:v1",
      input: "Give plenty of warm water. Do not skip doses.",
      source_language_code: "en-IN",
      target_language_code: "hi-IN",
      mode: "modern-colloquial",
      numerals_format: "international",
    }),
  );
  console.log(`  translated: ${translated.translated_text}`);

  // 4. Chat extraction (sarvam-105b, /v2/chat/completions, json_schema)
  const orderChat = await timed("Chat v2 sarvam-105b (json_schema, extraction)", () =>
    sarvam.chat.completionsV2({
      model: "sarvam-105b",
      messages: [
        {
          role: "system",
          content:
            "Extract only what was said. Never infer dose or duration. Put anything doubtful in unclear and leave null.",
        },
        {
          role: "user",
          content: "Give paracetamol 500 mg oral twice a day after food for 5 days.",
        },
      ],
      reasoning_effort: null as unknown as undefined,
      temperature: 0.6,
      max_tokens: 512,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "order_extract",
          strict: true,
          schema: {
            type: "object",
            properties: {
              drug_name: { type: ["string", "null"] },
              dose: { type: ["string", "null"] },
              route: { type: ["string", "null"] },
              times: { type: "array", items: { type: "string" } },
              food: { type: ["string", "null"], enum: ["before", "after", "any", null] },
              days: { type: ["integer", "null"] },
              unclear: { type: "array", items: { type: "string" } },
            },
            required: ["drug_name", "dose", "route", "times", "food", "days", "unclear"],
            additionalProperties: false,
          },
        },
      },
    }),
  );
  const extractContent = orderChat.choices?.[0]?.message?.content;
  console.log(`  sarvam-105b content: ${extractContent ?? "NULL"}`);

  // 5. Chat triage (sarvam-105b-conversations, /v2/chat/completions, json_schema)
  const triageChat = await timed("Chat v2 sarvam-105b-conversations (json_schema, triage)", () =>
    sarvam.chat.completionsV2({
      model: "sarvam-105b-conversations",
      messages: [
        {
          role: "system",
          content:
            "Answer only by picking line_index from the approved script. Escalate for symptoms, dose changes, missed doses, or any doubt.",
        },
        {
          role: "user",
          content:
            "Approved script:\n0: Give Paracetamol 500 mg after food at 08:00 and 20:00.\nQuestion: Can I take this before food?",
        },
      ],
      max_tokens: 256,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "triage_decision",
          strict: true,
          schema: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["answer", "escalate"] },
              line_index: { type: ["integer", "null"] },
              urgent: { type: "boolean" },
            },
            required: ["action", "line_index", "urgent"],
            additionalProperties: false,
          },
        },
      },
    }),
  );
  const triageContent = triageChat.choices?.[0]?.message?.content;
  console.log(`  sarvam-105b-conversations content: ${triageContent ?? "NULL"}`);
}

main().catch(() => {
  process.exit(1);
});
