import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { PATIENT_DOCUMENTS_BUCKET } from "../lib/documents";

try {
  process.loadEnvFile(".env.local");
} catch {
  // Env vars may already be set in the shell.
}

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
});

/**
 * Admin-only cleanup for unfinalized/invalid document upload orphans.
 * Ready versions and all patient documents are never touched.
 *
 * Usage:
 *   npm run cleanup:documents                 # dry run (default)
 *   npm run cleanup:documents -- --apply      # deletes storage objects + orphan rows
 *   npm run cleanup:documents -- --apply --hours=1
 */
async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const hoursArg = args.find((arg) => arg.startsWith("--hours="));
  const hours = Math.max(1, Number(hoursArg?.split("=")[1] ?? "24") || 24);

  const env = envSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  });
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const { data: versions, error } = await admin
    .from("patient_document_versions")
    .select("id, document_id, storage_path, upload_status, created_at")
    .in("upload_status", ["uploading", "invalid"])
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const orphans = versions ?? [];
  console.log(
    `${orphans.length} unfinalized/invalid document version(s) older than ${hours}h.`,
  );
  for (const version of orphans) {
    console.log(
      `  ${version.id} ${version.upload_status} ${version.storage_path} (${version.created_at})`,
    );
  }
  if (!apply) {
    console.log("Dry run only. Re-run with -- --apply to delete these orphans.");
    return;
  }

  for (const version of orphans) {
    const { error: removeError } = await admin.storage
      .from(PATIENT_DOCUMENTS_BUCKET)
      .remove([version.storage_path]);
    if (removeError) {
      console.error(`Storage cleanup failed for ${version.id}:`, removeError.message);
      continue;
    }
    const { error: deleteVersionError } = await admin
      .from("patient_document_versions")
      .delete()
      .eq("id", version.id);
    if (deleteVersionError) {
      console.error(`Row cleanup failed for ${version.id}:`, deleteVersionError.message);
      continue;
    }
    const { data: remaining, error: remainingError } = await admin
      .from("patient_document_versions")
      .select("id")
      .eq("document_id", version.document_id)
      .limit(1);
    if (!remainingError && (remaining ?? []).length === 0) {
      await admin.from("patient_documents").delete().eq("id", version.document_id);
    }
    console.log(`Deleted orphan version ${version.id}.`);
  }
}

main().catch((err) => {
  console.error("Cleanup failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
