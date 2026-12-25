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
}> = [
  { email: "doctor@sanjeevani.demo", fullName: "Dr. Meera Kulkarni", role: "doctor" },
  { email: "nurse@sanjeevani.demo", fullName: "Sister Ananya Nair", role: "nurse" },
  { email: "dispensary@sanjeevani.demo", fullName: "Rohan Deshmukh", role: "dispensary" },
];

const PATIENT_SEED: ReadonlyArray<{
  uhid: string;
  full_name: string;
  age: number;
  bed_number: string;
  language: SupportedLanguage;
  allergies: string[];
  admission_diagnosis: string;
}> = [
  {
    uhid: "SJ-DEMO-101",
    full_name: "Asha Devi",
    age: 58,
    bed_number: "101",
    language: "hi-IN",
    allergies: [],
    admission_diagnosis: "Community-acquired fever (demo)",
  },
  {
    uhid: "SJ-DEMO-102",
    full_name: "Karthik Subramanian",
    age: 44,
    bed_number: "102",
    language: "ta-IN",
    allergies: ["Penicillin"],
    admission_diagnosis: "Post-operative recovery (demo)",
  },
  {
    uhid: "SJ-DEMO-103",
    full_name: "Sujit Banerjee",
    age: 63,
    bed_number: "103",
    language: "bn-IN",
    allergies: [],
    admission_diagnosis: "Mild dehydration (demo)",
  },
  {
    uhid: "SJ-DEMO-104",
    full_name: "Lakshmi Reddy",
    age: 51,
    bed_number: "104",
    language: "te-IN",
    allergies: [],
    admission_diagnosis: "Acute gastroenteritis (demo)",
  },
  {
    uhid: "SJ-DEMO-105",
    full_name: "Mahesh Verma",
    age: 37,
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
        { id: user.id, full_name: staff.fullName, role: staff.role },
        { onConflict: "id" },
      );
    if (profileError) throw profileError;
  }

  const { error: patientError } = await admin
    .from("patients")
    .upsert(
      PATIENT_SEED.map((p) => ({ ...p, status: "admitted" })),
      { onConflict: "uhid" },
    );
  if (patientError) throw patientError;

  console.log(`Upserted ${STAFF_SEED.length} staff profiles and ${PATIENT_SEED.length} patients.`);
}

main().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
