import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelGu(food: string): string {
  if (food === "before") return "ભોજન પહેલાં";
  if (food === "after") return "ભોજન પછી";
  return "ભોજન સાથે અથવા વગર";
}

function routeLabelGu(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "મોઢેથી";
  if (lower === "iv") return "નસમાં (IV)";
  if (lower === "im") return "ઇન્જેક્શનથી (IM)";
  if (lower === "sc") return "ત્વચાની નીચે (SC)";
  if (lower === "topical") return "ત્વચા પર";
  if (lower === "inhaled") return "શ્વાસ દ્વારા";
  return route.trim();
}

export function renderGuDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelGu(order.route)}, ${foodLabelGu(order.food)}, સમય ${times} વાગ્યે, ${order.days} દિવસ સુધી આપો.`;
}

export const guTemplate: LanguageTemplate = {
  language: "gu-IN",
  heading: "આજનું દવાનું સમયપત્રક",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderGuDoseLine,
};
