import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { clearClinicalSchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(
    ["doctor", "nurse"],
    "Only doctors and nurses can record clinical clearance.",
  );
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "admission ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, clearClinicalSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("clear_admission_clinical", {
    p_admission: parsedId.id,
    p_allergies: parsed.data.allergies,
    p_diagnosis: parsed.data.diagnosis,
  });
  if (error) {
    return safeRpcErrorResponse(
      error,
      "Could not save clinical clearance.",
      "api/admissions/clinical-clearance",
    );
  }
  const saved = Array.isArray(data) ? data[0] : data;
  if (!saved) {
    return NextResponse.json({ error: "Could not save clinical clearance." }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    admissionId: saved.admission_id,
    allergies: saved.allergies ?? [],
    admittingDiagnosis: saved.admitting_diagnosis,
    activeDrugs: saved.active_drugs ?? [],
  });
}
