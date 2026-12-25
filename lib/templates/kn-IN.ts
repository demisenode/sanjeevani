import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelKn(food: string): string {
  if (food === "before") return "ಊಟಕ್ಕೂ ಮುನ್ನ";
  if (food === "after") return "ಊಟದ ನಂತರ";
  return "ಊಟದೊಂದಿಗೆ ಅಥವಾ ಇಲ್ಲದೆ";
}

function routeLabelKn(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "ಬಾಯಿಯ ಮೂಲಕ";
  if (lower === "iv") return "ಅಭಿಧಮನಿಯ ಮೂಲಕ (IV)";
  if (lower === "im") return "ಚುಚ್ಚುಮದ್ದಿನ ಮೂಲಕ (IM)";
  if (lower === "sc") return "ಚರ್ಮದ ಕೆಳಗೆ (SC)";
  if (lower === "topical") return "ಚರ್ಮದ ಮೇಲೆ";
  if (lower === "inhaled") return "ಉಸಿರಿನ ಮೂಲಕ";
  return route.trim();
}

export function renderKnDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelKn(order.route)}, ${foodLabelKn(order.food)}, ಸಮಯ ${times} ಗಂಟೆಗೆ, ${order.days} ದಿನಗಳವರೆಗೆ ನೀಡಿ.`;
}

export const knTemplate: LanguageTemplate = {
  language: "kn-IN",
  heading: "ಇಂದಿನ ಔಷಧ ವೇಳಾಪಟ್ಟಿ",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderKnDoseLine,
};
