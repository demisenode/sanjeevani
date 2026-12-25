import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelMr(food: string): string {
  if (food === "before") return "जेवणापूर्वी";
  if (food === "after") return "जेवणानंतर";
  return "जेवणासोबत किंवा त्याशिवाय";
}

function routeLabelMr(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "तोंडाने";
  if (lower === "iv") return "नसेतून (IV)";
  if (lower === "im") return "इंजेक्शनने (IM)";
  if (lower === "sc") return "त्वचेखाली (SC)";
  if (lower === "topical") return "त्वचेवर";
  if (lower === "inhaled") return "श्वासाद्वारे";
  return route.trim();
}

export function renderMrDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelMr(order.route)}, ${foodLabelMr(order.food)}, वेळ ${times} वाजता, ${order.days} दिवसांसाठी द्या.`;
}

export const mrTemplate: LanguageTemplate = {
  language: "mr-IN",
  heading: "आजच्या औषधांचे वेळापत्रक",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderMrDoseLine,
};
