import { z } from "zod";
import { isDoseOverdue } from "@/lib/orders";

export const coworkModeSchema = z.enum(["urgent", "shift_left", "handover"]);
export type CoworkMode = z.infer<typeof coworkModeSchema>;

export const coworkRequestSchema = z.object({
  mode: coworkModeSchema,
});

export type CoworkSeverity = "critical" | "warning" | "info";
export type CoworkJumpSection = "doses" | "notes" | "questions" | "clearance";

export interface CoworkAdmissionInput {
  id: string;
  bed_number: string;
  discharge_ready_at: string | null;
}

export interface CoworkDoseInput {
  id: string;
  admission_id: string;
  due_at: string;
  status: string;
  recorded_at: string | null;
}

export interface CoworkQuestionInput {
  id: string;
  admission_id: string;
  urgent: boolean;
  status: string;
}

export interface CoworkOrderInput {
  id: string;
  admission_id: string;
  status: string;
}

export interface CoworkInstructionInput {
  id: string;
  admission_id: string;
  status: string;
}

export interface CoworkRankInput {
  admissions: CoworkAdmissionInput[];
  doses: CoworkDoseInput[];
  questions: CoworkQuestionInput[];
  orders: CoworkOrderInput[];
  instructions: CoworkInstructionInput[];
}

export interface CoworkPriorityItem {
  admissionId: string;
  bedNumber: string;
  score: number;
  severity: CoworkSeverity;
  primaryReason: string;
  reasons: string[];
  jumpSection: CoworkJumpSection;
  counts: {
    urgentQuestions: number;
    openQuestions: number;
    overdueDoses: number;
    heldOrMissedDoses: number;
    staleGuides: number;
    dueSoonDoses: number;
    pendingDispense: number;
  };
}

export interface CoworkTotals {
  admittedBeds: number;
  urgentQuestions: number;
  openQuestions: number;
  overdueDoses: number;
  heldOrMissedDoses: number;
  staleGuides: number;
  dueSoonDoses: number;
  pendingDispense: number;
}

export interface CoworkResponse {
  mode: CoworkMode;
  generatedAt: string;
  summary: string;
  aiUsed: boolean;
  aiError: string | null;
  totals: CoworkTotals;
  items: CoworkPriorityItem[];
}

export const COWORK_PROMPTS: ReadonlyArray<{
  mode: CoworkMode;
  label: string;
  subtitle: string;
}> = [
  {
    mode: "urgent",
    label: "Urgent patients now",
    subtitle: "Highest-risk beds ranked first",
  },
  {
    mode: "shift_left",
    label: "What's left this shift?",
    subtitle: "Overdue, due soon, and pending handovers",
  },
  {
    mode: "handover",
    label: "Shift handover brief",
    subtitle: "Summary of open risks and follow-ups",
  },
];

const RECENT_EVENT_WINDOW_MS = 12 * 60 * 60 * 1000;
const DUE_SOON_WINDOW_MS = 60 * 60 * 1000;

function plural(count: number, singular: string, pluralWord = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function buildCoworkRanking(
  input: CoworkRankInput,
  nowMs: number = Date.now(),
): { items: CoworkPriorityItem[]; totals: CoworkTotals } {
  const countsByAdmission = new Map<string, CoworkPriorityItem["counts"]>();
  for (const adm of input.admissions) {
    countsByAdmission.set(adm.id, {
      urgentQuestions: 0,
      openQuestions: 0,
      overdueDoses: 0,
      heldOrMissedDoses: 0,
      staleGuides: 0,
      dueSoonDoses: 0,
      pendingDispense: 0,
    });
  }

  for (const q of input.questions) {
    if (q.status !== "open") continue;
    const counts = countsByAdmission.get(q.admission_id);
    if (!counts) continue;
    counts.openQuestions += 1;
    if (q.urgent) counts.urgentQuestions += 1;
  }

  for (const d of input.doses) {
    const counts = countsByAdmission.get(d.admission_id);
    if (!counts) continue;
    if (d.status === "due") {
      if (isDoseOverdue(d.status, d.due_at, nowMs)) {
        counts.overdueDoses += 1;
      } else {
        const dueMs = new Date(d.due_at).getTime();
        if (Number.isFinite(dueMs) && dueMs >= nowMs && dueMs - nowMs <= DUE_SOON_WINDOW_MS) {
          counts.dueSoonDoses += 1;
        }
      }
    } else if (d.status === "held" || d.status === "missed") {
      const eventMs = new Date(d.recorded_at ?? d.due_at).getTime();
      if (Number.isFinite(eventMs) && nowMs - eventMs <= RECENT_EVENT_WINDOW_MS) {
        counts.heldOrMissedDoses += 1;
      }
    }
  }

  for (const order of input.orders) {
    if (order.status !== "prescribed") continue;
    const counts = countsByAdmission.get(order.admission_id);
    if (!counts) continue;
    counts.pendingDispense += 1;
  }

  for (const inst of input.instructions) {
    if (inst.status !== "stale") continue;
    const counts = countsByAdmission.get(inst.admission_id);
    if (!counts) continue;
    counts.staleGuides += 1;
  }

  const totals: CoworkTotals = {
    admittedBeds: input.admissions.length,
    urgentQuestions: 0,
    openQuestions: 0,
    overdueDoses: 0,
    heldOrMissedDoses: 0,
    staleGuides: 0,
    dueSoonDoses: 0,
    pendingDispense: 0,
  };

  const items: CoworkPriorityItem[] = [];

  for (const adm of input.admissions) {
    const counts = countsByAdmission.get(adm.id)!;
    totals.urgentQuestions += counts.urgentQuestions;
    totals.openQuestions += counts.openQuestions;
    totals.overdueDoses += counts.overdueDoses;
    totals.heldOrMissedDoses += counts.heldOrMissedDoses;
    totals.staleGuides += counts.staleGuides;
    totals.dueSoonDoses += counts.dueSoonDoses;
    totals.pendingDispense += counts.pendingDispense;

    const score =
      counts.urgentQuestions * 1000 +
      counts.overdueDoses * 500 +
      counts.heldOrMissedDoses * 250 +
      counts.staleGuides * 120 +
      counts.openQuestions * 80 +
      counts.dueSoonDoses * 60 +
      counts.pendingDispense * 40;

    if (score === 0) continue;

    const reasons: string[] = [];
    if (counts.urgentQuestions > 0) {
      reasons.push(`${plural(counts.urgentQuestions, "urgent family question")}`);
    }
    if (counts.overdueDoses > 0) {
      reasons.push(`${plural(counts.overdueDoses, "overdue dose")}`);
    }
    if (counts.heldOrMissedDoses > 0) {
      reasons.push(`${plural(counts.heldOrMissedDoses, "held/missed dose")} (12h)`);
    }
    if (counts.staleGuides > 0) {
      reasons.push(`${plural(counts.staleGuides, "stale bedside guide")}`);
    }
    const nonUrgentOpen = counts.openQuestions - counts.urgentQuestions;
    if (nonUrgentOpen > 0) {
      reasons.push(`${plural(nonUrgentOpen, "open family question")}`);
    }
    if (counts.dueSoonDoses > 0) {
      reasons.push(`${plural(counts.dueSoonDoses, "dose")} due within 60 min`);
    }
    if (counts.pendingDispense > 0) {
      reasons.push(`${plural(counts.pendingDispense, "pending dispensary handover")}`);
    }

    const severity: CoworkSeverity =
      counts.urgentQuestions > 0 || counts.overdueDoses > 0
        ? "critical"
        : counts.heldOrMissedDoses > 0 || counts.staleGuides > 0 || nonUrgentOpen > 0
          ? "warning"
          : "info";

    const jumpSection: CoworkJumpSection =
      counts.urgentQuestions > 0
        ? "questions"
        : counts.overdueDoses > 0 || counts.heldOrMissedDoses > 0
          ? "doses"
          : counts.staleGuides > 0
            ? "clearance"
            : nonUrgentOpen > 0
              ? "questions"
              : "doses";

    items.push({
      admissionId: adm.id,
      bedNumber: adm.bed_number,
      score,
      severity,
      primaryReason: reasons[0] ?? "Needs review",
      reasons,
      jumpSection,
      counts,
    });
  }

  items.sort(
    (a, b) =>
      b.score - a.score ||
      a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true }),
  );

  return { items, totals };
}

export function buildFallbackCoworkSummary(
  mode: CoworkMode,
  items: CoworkPriorityItem[],
  totals: CoworkTotals,
): string {
  if (items.length === 0) {
    return `All ${totals.admittedBeds} admitted beds are clear right now. No urgent questions, overdue doses, or pending handovers.`;
  }

  const top = items[0];
  if (mode === "urgent") {
    return `Bed ${top.bedNumber} is #1 priority (${top.reasons.join(", ")}). ${plural(items.length, "bed")} need attention across ${totals.admittedBeds} admitted beds.`;
  }
  if (mode === "shift_left") {
    return `Left on shift: ${plural(totals.overdueDoses, "overdue dose")}, ${plural(totals.dueSoonDoses, "dose")} due within 60 min, ${plural(totals.pendingDispense, "pending dispensary handover")}, and ${plural(totals.openQuestions, "open family question")}.`;
  }
  return `Handover brief: ${plural(totals.urgentQuestions, "urgent question")}, ${plural(totals.overdueDoses, "overdue dose")}, ${plural(totals.heldOrMissedDoses, "held/missed dose")} in 12h, and ${plural(totals.staleGuides, "stale bedside guide")} awaiting doctor approval. Start with Bed ${top.bedNumber}.`;
}

export const COWORK_SUMMARY_SCHEMA = {
  name: "cowork_shift_summary",
  strict: true,
  schema: {
    type: "object",
    properties: {
      summary: {
        type: "string",
        description: "Concise 2-3 sentence operational ward brief strictly from provided JSON.",
      },
    },
    required: ["summary"],
    additionalProperties: false,
  },
} as const;

export const COWORK_SYSTEM_PROMPT =
  "You are a read-only hospital shift copilot for nurses. " +
  "Summarize the provided ranked ward JSON in 2 to 3 short, calm sentences. " +
  "Mention bed numbers in the exact priority order given. " +
  "NEVER invent drug names, doses, patient names, diagnoses, or clock times. " +
  "NEVER recommend changing, giving, holding, or stopping medication. " +
  "Return JSON matching the schema.";

export function buildCoworkUserPrompt(
  mode: CoworkMode,
  items: CoworkPriorityItem[],
  totals: CoworkTotals,
): string {
  const modeGoal =
    mode === "urgent"
      ? "Highlight which bed needs attention first and why."
      : mode === "shift_left"
        ? "Summarize remaining shift tasks: overdue doses, due soon within 60 minutes, pending dispensary handovers, and open family questions."
        : "Write a concise shift handover brief covering urgent questions, overdue or held/missed doses, and stale bedside guides.";

  const payload = {
    mode,
    goal: modeGoal,
    totals,
    ranked_beds: items.slice(0, 8).map((item, idx) => ({
      rank: idx + 1,
      bed: item.bedNumber,
      severity: item.severity,
      reasons: item.reasons,
    })),
  };

  return JSON.stringify(payload);
}
