import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabel(food: string): string {
  if (food === "before") return "before food";
  if (food === "after") return "after food";
  return "with or without food";
}

function routeLabel(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "by mouth";
  if (lower === "iv") return "by IV";
  if (lower === "im") return "by injection (IM)";
  if (lower === "sc") return "under the skin (SC)";
  if (lower === "topical") return "on the skin";
  if (lower === "inhaled") return "by inhaler";
  return route.trim();
}

export function renderEnDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  const dayWord = order.days === 1 ? "day" : "days";
  return `Give ${order.drug_name.trim()} ${order.dose.trim()} ${routeLabel(order.route)} ${foodLabel(order.food)} at ${times} for ${order.days} ${dayWord}.`;
}

export const enTemplate: LanguageTemplate = {
  language: "en-IN",
  heading: "Today's medicine schedule",
  nativeVerified: true,
  renderDoseLine: renderEnDoseLine,
};
