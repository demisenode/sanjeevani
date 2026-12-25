import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelOd(food: string): string {
  if (food === "before") return "ଖାଇବା ପୂର୍ବରୁ";
  if (food === "after") return "ଖାଇବା ପରେ";
  return "ଖାଇବା ସହିତ କିମ୍ବା ବିନା";
}

function routeLabelOd(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "ପାଟିରେ";
  if (lower === "iv") return "ଶିରାରେ (IV)";
  if (lower === "im") return "ଇଞ୍ଜେକସନ ଦ୍ୱାରା (IM)";
  if (lower === "sc") return "ଚର୍ମ ତଳେ (SC)";
  if (lower === "topical") return "ଚର୍ମରେ";
  if (lower === "inhaled") return "ନିଶ୍ୱାସ ଦ୍ୱାରା";
  return route.trim();
}

export function renderOdDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelOd(order.route)}, ${foodLabelOd(order.food)}, ସମୟ ${times}, ${order.days} ଦିନ ପାଇଁ ଦିଅନ୍ତୁ।`;
}

export const odTemplate: LanguageTemplate = {
  language: "od-IN",
  heading: "ଆଜିର ଔଷଧ ସମୟସୂଚୀ",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderOdDoseLine,
};
