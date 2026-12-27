export const APP_NAME = "Sanjeevani";
export const PROTOTYPE_NOTICE = "Prototype, not for clinical use";

export const USER_ROLES = ["doctor", "nurse", "dispensary", "receptionist", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_HOME: Record<UserRole, string> = {
  doctor: "/doctor",
  nurse: "/nurse",
  dispensary: "/dispensary",
  receptionist: "/reception",
  admin: "/admin",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  doctor: "Doctor",
  nurse: "Nurse",
  dispensary: "Dispensary",
  receptionist: "Receptionist",
  admin: "Admin",
};

export const SUPPORTED_LANGUAGES = [
  "hi-IN",
  "en-IN",
  "bn-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export function isSupportedLanguage(
  code: string | null | undefined,
): code is SupportedLanguage {
  return (
    typeof code === "string" &&
    (SUPPORTED_LANGUAGES as readonly string[]).includes(code)
  );
}

export const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  "hi-IN": "Hindi",
  "en-IN": "English",
  "bn-IN": "Bengali",
  "gu-IN": "Gujarati",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "mr-IN": "Marathi",
  "od-IN": "Odia",
  "pa-IN": "Punjabi",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
};

export const BEDSIDE_BUCKET = "bedside-audio";
export const PATIENT_DOCUMENTS_BUCKET = "patient-documents";
export const DAY1_SMOKE_AUDIO_PATH = "smoke/day1-hi.wav";
export const SIGNED_URL_TTL_SECONDS = 600; // 10 minutes
