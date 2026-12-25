import type { LanguageTemplate, TemplateOrder } from "./types";

function foodLabelBn(food: string): string {
  if (food === "before") return "খাবারের আগে";
  if (food === "after") return "খাবারের পরে";
  return "খাবারের সাথে বা ছাড়া";
}

function routeLabelBn(route: string): string {
  const lower = route.trim().toLowerCase();
  if (lower === "oral") return "মুখে";
  if (lower === "iv") return "শিরায় (IV)";
  if (lower === "im") return "ইঞ্জেকশনে (IM)";
  if (lower === "sc") return "ত্বকের নিচে (SC)";
  if (lower === "topical") return "ত্বকে";
  if (lower === "inhaled") return "শ্বাসের মাধ্যমে";
  return route.trim();
}

export function renderBnDoseLine(order: TemplateOrder): string {
  const times = order.times.join(", ");
  return `${order.drug_name.trim()} ${order.dose.trim()} ${routeLabelBn(order.route)}, ${foodLabelBn(order.food)}, সময় ${times}, ${order.days} দিনের জন্য দিন।`;
}

export const bnTemplate: LanguageTemplate = {
  language: "bn-IN",
  heading: "আজকের ওষুধের সময়সূচি",
  nativeVerified: false, // Pending native-speaker review (see docs/TEMPLATE_REVIEW.md)
  renderDoseLine: renderBnDoseLine,
};
