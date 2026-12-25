import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "../constants";
import { bnTemplate } from "./bn-IN";
import { enTemplate } from "./en-IN";
import { guTemplate } from "./gu-IN";
import { hiTemplate } from "./hi-IN";
import { knTemplate } from "./kn-IN";
import { mlTemplate } from "./ml-IN";
import { mrTemplate } from "./mr-IN";
import { odTemplate } from "./od-IN";
import { paTemplate } from "./pa-IN";
import { taTemplate } from "./ta-IN";
import { teTemplate } from "./te-IN";
import type { LanguageTemplate, TemplateOrder } from "./types";

export type { LanguageTemplate, TemplateOrder };

const TEMPLATES: Partial<Record<SupportedLanguage, LanguageTemplate>> = {
  "hi-IN": hiTemplate,
  "en-IN": enTemplate,
  "bn-IN": bnTemplate,
  "gu-IN": guTemplate,
  "kn-IN": knTemplate,
  "ml-IN": mlTemplate,
  "mr-IN": mrTemplate,
  "od-IN": odTemplate,
  "pa-IN": paTemplate,
  "ta-IN": taTemplate,
  "te-IN": teTemplate,
};

/**
 * True only for languages with a fixed deterministic dose template in this repo.
 * Every supported language has its own template so schedule lines are never spoken
 * in the wrong language.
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
