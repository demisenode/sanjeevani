import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelHi(food: string): string {
  if (food === "before") return "खाना खाने से पहले";
  if (food === "after") return "खाना खाने के बाद";
  return "खाने के साथ या बिना";
}

function routeLabelHi(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "मुंह से";
  if (lower === "iv") return "नस में (IV)";
  if (lower === "im") return "इंजेक्शन से (IM)";
  if (lower === "sc") return "त्वचा के नीचे (SC)";
  if (lower === "topical") return "त्वचा पर";
  if (lower === "inhaled") return "सांस के द्वारा";
  return route.trim();
}

export function renderHiDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelHi(order.route)}, ${foodLabelHi(order.food)}, समय ${times} बजे, ${order.days} दिन तक दें।`;
}

export const hiTemplate: LanguageTemplate = {
  language: "hi-IN",
  heading: "आज की दवाइयों का समय",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderHiDoseLine,
};
