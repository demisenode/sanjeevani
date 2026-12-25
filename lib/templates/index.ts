import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "../constants";
import { enTemplate } from "./en-IN";
import { hiTemplate } from "./hi-IN";
import { taTemplate } from "./ta-IN";
import type { LanguageTemplate, TemplateOrder } from "./types";

export type { LanguageTemplate, TemplateOrder };

const TEMPLATES: Partial<Record<SupportedLanguage, LanguageTemplate>> = {
  "en-IN": enTemplate,
  "hi-IN": hiTemplate,
  "ta-IN": taTemplate,
};

/**
 * True only for languages with a fixed deterministic dose template in this repo.
 * Languages without a template must NOT be offered for instruction drafting:
 * falling back to English schedule lines mislabels and mis-speaks them.
 */
export function hasNativeTemplate(language: SupportedLanguage): boolean {
  return Boolean(TEMPLATES[language]);
}

export function supportedTemplateLanguages(): SupportedLanguage[] {
  return SUPPORTED_LANGUAGES.filter((language) => hasNativeTemplate(language));
}

export function getTemplate(language: SupportedLanguage): LanguageTemplate {
  return TEMPLATES[language] ?? enTemplate;
}

/**
 * Deterministic schedule rendering from confirmed database order fields only.
 * Never calls an LLM for drug names, doses, routes, clock times, or durations.
 */
export function renderDoseLines(
  orders: TemplateOrder[],
  language: SupportedLanguage,
): string[] {
  const template = getTemplate(language);
  return orders.map((order) => template.renderDoseLine(order));
}

export function renderFullSchedule(
  orders: TemplateOrder[],
  language: SupportedLanguage,
): string {
  return renderDoseLines(orders, language).join("\n");
}
