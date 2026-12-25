import { NextResponse } from "next/server";
import { hashBedsideToken, isBedsideLinkActive } from "@/lib/bedside";
import { BEDSIDE_BUCKET, SIGNED_URL_TTL_SECONDS } from "@/lib/constants";
import { loadFamilyGuides } from "@/lib/family-guides";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid bedside link." }, { status: 404 });
  }

  const tokenHash = hashBedsideToken(token);
  const admin = createSupabaseAdminClient();

  const { data: link } = await admin
    .from("bedside_links")
    .select("token_hash, patient_id, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!link || !isBedsideLinkActive(link)) {
    return NextResponse.json(
      { error: "This bedside link has expired or been revoked." },
      { status: 403 },
    );
  }

  const [{ data: rows, error }, guides] = await Promise.all([
    admin
      .from("questions")
      .select(
        "id, original_text, urgent, status, reply_translated, reply_audio_path, created_at, replied_at",
      )
      .eq("link_token_hash", tokenHash)
      .order("created_at", { ascending: false })
      .limit(20),
    loadFamilyGuides(link.patient_id),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const questions = await Promise.all(
    (rows ?? []).map(async (row) => {
      let replyAudioUrl: string | null = null;
      if (row.reply_audio_path) {
        const { data: signed } = await admin.storage
          .from(BEDSIDE_BUCKET)
          .createSignedUrl(row.reply_audio_path, SIGNED_URL_TTL_SECONDS);
        replyAudioUrl = signed?.signedUrl ?? null;
      }
      return {
        id: row.id,
        originalText: row.original_text,
        urgent: row.urgent,
        status: row.status,
        replyText: row.reply_translated,
        replyAudioUrl,
        createdAt: row.created_at,
        repliedAt: row.replied_at,
      };
    }),
  );

  return NextResponse.json({ questions, guides });
}
