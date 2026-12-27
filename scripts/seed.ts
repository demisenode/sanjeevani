import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { SupportedLanguage, UserRole } from "../lib/constants";

try {
  process.loadEnvFile(".env.local");
} catch {
  // Env vars may already be set in the shell.
}

const seedEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
  SEED_PASSWORD: z.string().min(8).optional(),
});

const STAFF_SEED: ReadonlyArray<{
  email: string;
  fullName: string;
  role: UserRole;
  staffCode: string;
}> = [
  { email: "doctor@sanjeevani.demo", fullName: "Dr. Meera Kulkarni", role: "doctor", staffCode: "SJ-DOC-001" },
  { email: "nurse@sanjeevani.demo", fullName: "Sister Ananya Nair", role: "nurse", staffCode: "SJ-NUR-001" },
  { email: "dispensary@sanjeevani.demo", fullName: "Rohan Deshmukh", role: "dispensary", staffCode: "SJ-DSP-001" },
  { email: "receptionist@sanjeevani.demo", fullName: "Priya Sharma", role: "receptionist", staffCode: "SJ-REC-001" },
  { email: "admin@sanjeevani.demo", fullName: "Hospital Admin", role: "admin", staffCode: "SJ-ADM-001" },
];

const PATIENT_SEED: ReadonlyArray<{
  uhid: string;
  full_name: string;
  age: number;
  phone: string;
  attendant_name: string;
  attendant_phone: string;
  bed_number: string;
  language: SupportedLanguage;
  allergies: string[];
  admission_diagnosis: string;
}> = [
  {
    uhid: "SJ-DEMO-101",
    full_name: "Asha Devi",
    age: 58,
    phone: "+91-90000-00101",
    attendant_name: "Ramesh Devi",
    attendant_phone: "+91-90000-01101",
    bed_number: "101",
    language: "hi-IN",
    allergies: [],
    admission_diagnosis: "Community-acquired fever (demo)",
  },
  {
    uhid: "SJ-DEMO-102",
    full_name: "Karthik Subramanian",
    age: 44,
    phone: "+91-90000-00102",
    attendant_name: "Meena Subramanian",
    attendant_phone: "+91-90000-01102",
    bed_number: "102",
    language: "ta-IN",
    allergies: ["Penicillin"],
    admission_diagnosis: "Post-operative recovery (demo)",
  },
  {
    uhid: "SJ-DEMO-103",
    full_name: "Sujit Banerjee",
    age: 63,
    phone: "+91-90000-00103",
    attendant_name: "Rina Banerjee",
    attendant_phone: "+91-90000-01103",
    bed_number: "103",
    language: "bn-IN",
    allergies: [],
    admission_diagnosis: "Mild dehydration (demo)",
  },
  {
    uhid: "SJ-DEMO-104",
    full_name: "Lakshmi Reddy",
    age: 51,
    phone: "+91-90000-00104",
    attendant_name: "Suresh Reddy",
    attendant_phone: "+91-90000-01104",
    bed_number: "104",
    language: "te-IN",
    allergies: [],
    admission_diagnosis: "Acute gastroenteritis (demo)",
  },
  {
    uhid: "SJ-DEMO-105",
    full_name: "Mahesh Verma",
    age: 37,
    phone: "+91-90000-00105",
    attendant_name: "Neha Verma",
    attendant_phone: "+91-90000-01105",
    bed_number: "105",
    language: "hi-IN",
    allergies: [],
    admission_diagnosis: "Viral respiratory infection (demo)",
  },
];

async function main() {
  const env = seedEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    SEED_PASSWORD: process.env.SEED_PASSWORD,
  });

  const password = env.SEED_PASSWORD ?? "SanjeevaniDemo!2026";
  if (!env.SEED_PASSWORD) {
    console.warn("SEED_PASSWORD not set; using default demo password for invented accounts.");
  }

  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: existingList, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 100,
  });
  if (listError) throw listError;

  const userByEmail = new Map(
    existingList.users.filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u]),
  );
  const userIdByEmail = new Map<string, string>();

  for (const staff of STAFF_SEED) {
    let user = userByEmail.get(staff.email);
    if (!user) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: staff.email,
        password,
        email_confirm: true,
        app_metadata: { role: staff.role },
        user_metadata: { full_name: staff.fullName, role: staff.role },
      });
      if (createError || !created.user) {
        throw createError ?? new Error(`Failed creating ${staff.email}`);
      }
      user = created.user;
      console.log(`Created staff auth user: ${staff.email} (${staff.role})`);
    } else {
      if (user.app_metadata?.role !== staff.role) {
        await admin.auth.admin.updateUserById(user.id, {
          app_metadata: { ...user.app_metadata, role: staff.role },
        });
      }
      console.log(`Existing staff auth user: ${staff.email} (${staff.role})`);
    }

    const { error: profileError } = await admin
      .from("staff_profiles")
      .upsert(
        {
          id: user.id,
          full_name: staff.fullName,
          role: staff.role,
          staff_code: staff.staffCode,
          is_active: true,
          must_reset_password: false,
        },
        { onConflict: "id" },
      );
    if (profileError) throw profileError;
    userIdByEmail.set(staff.email.toLowerCase(), user.id);
  }

  const { error: patientError } = await admin.from("patients").upsert(
    PATIENT_SEED.map(
      ({
        uhid,
        full_name,
        age,
        phone,
        attendant_name,
        attendant_phone,
      }) => ({ uhid, full_name, age, phone, attendant_name, attendant_phone }),
    ),
    { onConflict: "uhid" },
  );
  if (patientError) throw patientError;

  const { data: patientRows, error: patientFetchError } = await admin
    .from("patients")
    .select("id, uhid")
    .in(
      "uhid",
      PATIENT_SEED.map((p) => p.uhid),
    );
  if (patientFetchError) throw patientFetchError;
  const patientIdByUhid = new Map((patientRows ?? []).map((row) => [row.uhid, row.id]));

  const { error: bedError } = await admin
    .from("ward_beds")
    .upsert(
      ["101", "102", "103", "104", "105"].map((label) => ({ label, active: true })),
      { onConflict: "label" },
    );
  if (bedError) throw bedError;

  const { data: bedRows, error: bedFetchError } = await admin
    .from("ward_beds")
    .select("id, label")
    .in(
      "label",
      PATIENT_SEED.map((p) => p.bed_number),
    );
  if (bedFetchError) throw bedFetchError;
  const bedIdByLabel = new Map((bedRows ?? []).map((row) => [row.label, row.id]));
  const doctorId = userIdByEmail.get("doctor@sanjeevani.demo") ?? null;

  for (const seedPatient of PATIENT_SEED) {
    const patientId = patientIdByUhid.get(seedPatient.uhid);
    const bedId = bedIdByLabel.get(seedPatient.bed_number);
    if (!patientId || !bedId) {
      throw new Error(`Missing seeded patient or bed for ${seedPatient.uhid}`);
    }
    const { data: existingAdmission, error: admissionError } = await admin
      .from("admissions")
      .select("id")
      .eq("patient_id", patientId)
      .eq("status", "admitted")
      .maybeSingle();
    if (admissionError) throw admissionError;
    if (existingAdmission) continue;

    const { error: insertAdmissionError } = await admin.from("admissions").insert({
      patient_id: patientId,
      bed_id: bedId,
      language: seedPatient.language,
      status: "admitted",
      allergies: seedPatient.allergies,
      admitting_diagnosis: seedPatient.admission_diagnosis,
      clinically_cleared_by: doctorId,
      clinically_cleared_at: doctorId ? new Date().toISOString() : null,
      created_by: doctorId,
    });
    if (insertAdmissionError) throw insertAdmissionError;
  }

  console.log(
    `Upserted ${STAFF_SEED.length} staff profiles, ${PATIENT_SEED.length} patients, and active demo stays.`,
  );
}

main().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
