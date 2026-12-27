import { NextResponse } from "next/server";
import { requireStaffRole } from "@/lib/api";
import {
  MAX_DICTATE_AUDIO_BYTES,
  dictateTargetSchema,
  safeSarvamErrorSummary,
} from "@/lib/reception-ai";
import { dictateReceptionAudio } from "@/lib/sarvam/client";
import { isAllowedAudioMime } from "@/lib/sarvam/order-extract";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can use reception voice dictation.",
  );
  if (auth.error) return auth.error;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const rawFile = formData.get("file");
  if (!(rawFile instanceof File)) {
    return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
  }
  if (rawFile.size <= 0 || rawFile.size > MAX_DICTATE_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio must be non-empty and 10 MB or smaller." },
      { status: 400 },
    );
  }
  if (rawFile.type && !isAllowedAudioMime(rawFile.type)) {
    return NextResponse.json({ error: "Unsupported audio format." }, { status: 400 });
  }

  const parsedTarget = dictateTargetSchema.safeParse(formData.get("target"));
  if (!parsedTarget.success) {
    return NextResponse.json({ error: "Invalid dictation target." }, { status: 400 });
  }

  const rawLang = formData.get("languageCode");
  const languageCode = typeof rawLang === "string" && rawLang.trim() ? rawLang.trim() : "auto";

  try {
    const result = await dictateReceptionAudio({
      file: rawFile,
      target: parsedTarget.data,
      languageCode,
    });
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[api/reception/dictate] Sarvam Dictate failed:", safeSarvamErrorSummary(err));
    return NextResponse.json(
      { error: "Sarvam Dictate is unavailable right now. Type details manually." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
