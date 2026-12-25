import type { SupportedLanguage } from "../constants";

export interface TemplateOrder {
  drug_name: string;
  dose: string;
  route: string;
  times: string[];
  food: string;
  days: number;
}

export interface LanguageTemplate {
  language: SupportedLanguage;
  heading: string;
  nativeVerified: boolean;
  renderDoseLine: (order: TemplateOrder) => string;
}
