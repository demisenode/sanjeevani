import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { updateIdentitySchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can update patient identity.",
  );
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "admission ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, updateIdentitySchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("patient_id")
    .eq("id", parsedId.id)
    .single();
  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }

  const input = parsed.data;
  const { error } = await supabase.rpc("update_patient_identity", {
    p_patient: admission.patient_id,
    p_full_name: input.fullName,
    p_age: input.age,
    p_phone: input.phone,
    p_attendant_name: input.attendantName ?? null,
    p_attendant_phone: input.attendantPhone ?? null,
    p_language: input.language,
    p_admission: parsedId.id,
  });
  if (error) {
    return safeRpcErrorResponse(
      error,
      "Could not update patient identity.",
      "api/reception/admissions/identity",
    );
  }
  return NextResponse.json({ ok: true });
}
