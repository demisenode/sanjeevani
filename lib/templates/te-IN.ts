import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelTe(food: string): string {
  if (food === "before") return "భోజనానికి ముందు";
  if (food === "after") return "భోజనం తర్వాత";
  return "భోజనంతో పాటు లేదా లేకుండా";
}

function routeLabelTe(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "నోటి ద్వారా";
  if (lower === "iv") return "సిర ద్వారా (IV)";
  if (lower === "im") return "ఇంజెక్షన్ ద్వారా (IM)";
  if (lower === "sc") return "చర్మం కింద (SC)";
  if (lower === "topical") return "చర్మంపై";
  if (lower === "inhaled") return "శ్వాస ద్వారా";
  return route.trim();
}

export function renderTeDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelTe(order.route)}, ${foodLabelTe(order.food)}, సమయం ${times} గంటలకు, ${order.days} రోజుల పాటు ఇవ్వండి.`;
}

export const teTemplate: LanguageTemplate = {
  language: "te-IN",
  heading: "నేటి మందుల సమయ పట్టిక",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderTeDoseLine,
};
