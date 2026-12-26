import { NextResponse } from "next/server";
import {
  parseJsonBody,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { createAdmissionSchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can admit patients.");
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createAdmissionSchema);
  if (parsed.error) return parsed.error;

  const input = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_admission", {
    p_patient: input.patientId ?? null,
    p_full_name: input.patientId ? null : input.fullName,
    p_age: input.patientId ? null : (input.age ?? null),
    p_phone: input.patientId ? null : input.phone,
    p_attendant_name: input.attendantName ?? null,
    p_attendant_phone: input.attendantPhone ?? null,
    p_language: input.language,
    p_bed: input.bedId,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not create admission.", "api/reception/admissions");
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json({ error: "Could not create admission." }, { status: 500 });
  }
  return NextResponse.json(
    {
      ok: true,
      admissionId: row.admission_id,
      patientId: row.patient_id,
      uhid: row.uhid,
    },
    { status: 201 },
  );
}
