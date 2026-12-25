import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelMl(food: string): string {
  if (food === "before") return "ഭക്ഷണത്തിന് മുമ്പ്";
  if (food === "after") return "ഭക്ഷണത്തിന് ശേഷം";
  return "ഭക്ഷണത്തോടൊപ്പം അല്ലെങ്കിൽ ഇല്ലാതെ";
}

function routeLabelMl(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "വായിലൂടെ";
  if (lower === "iv") return "സിരയിലൂടെ (IV)";
  if (lower === "im") return "കുത്തിവയ്പ്പിലൂടെ (IM)";
  if (lower === "sc") return "തൊലിക്കടിയിൽ (SC)";
  if (lower === "topical") return "തൊലിയിൽ";
  if (lower === "inhaled") return "ശ്വാസത്തിലൂടെ";
  return route.trim();
}

export function renderMlDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelMl(order.route)}, ${foodLabelMl(order.food)}, സമയം ${times}, ${order.days} ദിവസത്തേക്ക് നൽകുക.`;
}

export const mlTemplate: LanguageTemplate = {
  language: "ml-IN",
  heading: "ഇന്നത്തെ മരുന്ന് സമയക്രമം",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderMlDoseLine,
};
