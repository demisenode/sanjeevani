import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelTa(food: string): string {
  if (food === "before") return "உணவுக்கு முன்";
  if (food === "after") return "உணவுக்குப் பின்";
  return "உணவுடன் அல்லது உணவின்றி";
}

function routeLabelTa(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "வாய் வழியாக";
  if (lower === "iv") return "நரம்பு வழியாக (IV)";
  if (lower === "im") return "ஊசி வழியாக (IM)";
  if (lower === "sc") return "தோலுக்கு அடியில் (SC)";
  if (lower === "topical") return "தோலின் மேல்";
  if (lower === "inhaled") return "மூச்சு வழியாக";
  return route.trim();
}

export function renderTaDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelTa(order.route)}, ${foodLabelTa(order.food)}, நேரம் ${times}, ${order.days} நாட்களுக்கு கொடுக்கவும்.`;
}

export const taTemplate: LanguageTemplate = {
  language: "ta-IN",
  heading: "இன்றைய மருந்து அட்டவணை",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderTaDoseLine,
};
