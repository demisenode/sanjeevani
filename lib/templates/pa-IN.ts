import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelPa(food: string): string {
  if (food === "before") return "ਖਾਣੇ ਤੋਂ ਪਹਿਲਾਂ";
  if (food === "after") return "ਖਾਣੇ ਤੋਂ ਬਾਅਦ";
  return "ਖਾਣੇ ਨਾਲ ਜਾਂ ਬਿਨਾਂ";
}

function routeLabelPa(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "ਮੂੰਹ ਰਾਹੀਂ";
  if (lower === "iv") return "ਨਸ ਰਾਹੀਂ (IV)";
  if (lower === "im") return "ਟੀਕੇ ਰਾਹੀਂ (IM)";
  if (lower === "sc") return "ਚਮੜੀ ਦੇ ਹੇਠਾਂ (SC)";
  if (lower === "topical") return "ਚਮੜੀ ਉੱਤੇ";
  if (lower === "inhaled") return "ਸਾਹ ਰਾਹੀਂ";
  return route.trim();
}

export function renderPaDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelPa(order.route)}, ${foodLabelPa(order.food)}, ਸਮਾਂ ${times} ਵਜੇ, ${order.days} ਦਿਨਾਂ ਲਈ ਦਿਓ।`;
}

export const paTemplate: LanguageTemplate = {
  language: "pa-IN",
  heading: "ਅੱਜ ਦੀ ਦਵਾਈ ਸਮਾਂ-ਸੂਚੀ",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderPaDoseLine,
};
