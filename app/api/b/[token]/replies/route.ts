import { NextResponse } from "next/server";
import { resolveActiveBedsideLink } from "@/lib/bedside";
import { BEDSIDE_BUCKET, SIGNED_URL_TTL_SECONDS } from "@/lib/constants";
import { loadFamilyGuides } from "@/lib/family-guides";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const admin = createSupabaseAdminClient();

  const linkResult = await resolveActiveBedsideLink(admin, token);
  if (!linkResult.ok) {
    return NextResponse.json(
      { error: linkResult.error },
      { status: linkResult.status },
    );
  }
  const { tokenHash, link } = linkResult;

  const [{ data: rows, error }, guides] = await Promise.all([
    admin
      .from("questions")
      .select(
        "id, original_text, urgent, status, reply_translated, reply_audio_path, created_at, replied_at",
      )
      .eq("link_token_hash", tokenHash)
      .order("created_at", { ascending: false })
      .limit(20),
    loadFamilyGuides(link.admission_id),
  ]);

  if (error) {
    console.error("[api/b/replies] failed to load questions:", error);
    return NextResponse.json(
      { error: "Unable to load replies right now." },
      { status: 500 },
    );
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
