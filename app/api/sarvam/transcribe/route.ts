import { NextResponse } from "next/server";
import { requireStaffRole } from "@/lib/api";
import { isSupportedLanguage } from "@/lib/constants";
import { transcribeAudio } from "@/lib/sarvam/client";
import {
  MAX_AUDIO_BYTES,
  buildKeyterms,
  isAllowedAudioMime,
  transcribeMetaSchema,
} from "@/lib/sarvam/order-extract";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor", "nurse"],
    "Only doctors or nurses can transcribe audio.",
  );
  if (auth.error) return auth.error;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data with an audio file." },
      { status: 400 },
    );
  }

  const audio = formData.get("audio");
  if (!(audio instanceof File)) {
    return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
  }
  if (audio.size === 0) {
    return NextResponse.json({ error: "Audio recording is empty." }, { status: 400 });
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio file is too large. Keep recordings under 30 seconds." },
      { status: 413 },
    );
  }
  if (!isAllowedAudioMime(audio.type, audio.name)) {
    return NextResponse.json(
      { error: "Unsupported audio format. Use WebM, MP4/M4A, WAV, OGG, or MP3." },
      { status: 415 },
    );
  }

  const rawLanguage = formData.get("languageCode");
  const parsedMeta = transcribeMetaSchema.safeParse({
    admissionId: formData.get("admissionId"),
    mode: formData.get("mode") ?? "codemix",
    languageCode:
      typeof rawLanguage === "string" && rawLanguage.trim().length > 0
        ? rawLanguage.trim()
        : undefined,
  });

  if (!parsedMeta.success) {
    return NextResponse.json(
      { error: parsedMeta.error.issues[0]?.message ?? "Invalid transcription request." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, language, status")
    .eq("id", parsedMeta.data.admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Transcription is only available for admitted patients." },
      { status: 409 },
    );
  }

  const { data: activeOrders } = await supabase
    .from("medication_orders")
    .select("drug_name")
    .eq("admission_id", parsedMeta.data.admissionId)
    .in("status", ["prescribed", "dispensed"]);

  const keyterms = buildKeyterms((activeOrders ?? []).map((row) => row.drug_name));
  const languageCode =
    parsedMeta.data.languageCode ??
    (isSupportedLanguage(admission.language) ? admission.language : undefined);

  try {
    const result = await transcribeAudio({
      file: audio,
      mode: parsedMeta.data.mode,
      languageCode,
      keyterms,
    });

    if (!result.transcript) {
      return NextResponse.json(
        { error: "No speech detected. Try again closer to the mic or type the order manually." },
        { status: 422 },
      );
    }

    return NextResponse.json({
      transcript: result.transcript,
      languageCode: result.languageCode,
      keytermsUsed: keyterms.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transcription failed.";
    return NextResponse.json(
      { error: `Sarvam transcription failed: ${message}. Please type the order manually.` },
      { status: 502 },
    );
  }
}
