import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "../constants";
import { formatFoodTiming } from "../orders";
import type { LanguageTemplate, TemplateOrder } from "./types";

export type { LanguageTemplate, TemplateOrder };

type RouteKey = "oral" | "iv" | "im" | "sc" | "topical" | "inhaled";
type FoodKey = "before" | "after" | "any";
type DayPeriodKey = "morning" | "afternoon" | "evening" | "night";

interface TemplateConfig {
  heading: string;
  nativeVerified: boolean;
  routes: Record<RouteKey, string>;
  foods: Record<FoodKey, string>;
  dayPeriods: Record<DayPeriodKey, string>;
  timeLabel: string;
  clockWord: string;
  dayOne: string;
  dayOther: string;
  giveVerb: string;
}

const TEMPLATE_CONFIGS: Partial<Record<SupportedLanguage, TemplateConfig>> = {
  "en-IN": {
    heading: "Today's medicine schedule",
    nativeVerified: true,
    routes: {
      oral: "by mouth",
      iv: "by IV",
      im: "by injection (IM)",
      sc: "under the skin (SC)",
      topical: "on the skin",
      inhaled: "by inhaler",
    },
    foods: {
      before: formatFoodTiming("before"),
      after: formatFoodTiming("after"),
      any: formatFoodTiming("any"),
    },
    dayPeriods: {
      morning: "in the morning",
      afternoon: "in the afternoon",
      evening: "in the evening",
      night: "at night",
    },
    timeLabel: "at",
    clockWord: "",
    dayOne: "day",
    dayOther: "days",
    giveVerb: "",
  },
  // All non-English templates below are pending native-speaker review (see docs/TEMPLATE_REVIEW.md).
  "hi-IN": {
    heading: "आज की दवाइयों का समय",
    nativeVerified: false,
    routes: {
      oral: "मुंह से",
      iv: "नस में (IV)",
      im: "इंजेक्शन से (IM)",
      sc: "त्वचा के नीचे (SC)",
      topical: "त्वचा पर",
      inhaled: "सांस के द्वारा",
    },
    foods: {
      before: "खाना खाने से पहले",
      after: "खाना खाने के बाद",
      any: "खाने के साथ या बिना",
    },
    dayPeriods: {
      morning: "सुबह",
      afternoon: "दोपहर",
      evening: "शाम",
      night: "रात",
    },
    timeLabel: "समय",
    clockWord: "बजे",
    dayOne: "दिन तक",
    dayOther: "दिन तक",
    giveVerb: "दें।",
  },
  "bn-IN": {
    heading: "আজকের ওষুধের সময়সূচি",
    nativeVerified: false,
    routes: {
      oral: "মুখে",
      iv: "শিরায় (IV)",
      im: "ইঞ্জেকশনে (IM)",
      sc: "ত্বকের নিচে (SC)",
      topical: "ত্বকে",
      inhaled: "শ্বাসের মাধ্যমে",
    },
    foods: {
      before: "খাবারের আগে",
      after: "খাবারের পরে",
      any: "খাবারের সাথে বা ছাড়া",
    },
    dayPeriods: {
      morning: "সকাল",
      afternoon: "দুপুর",
      evening: "সন্ধ্যা",
      night: "রাত",
    },
    timeLabel: "সময়",
    clockWord: "টায়",
    dayOne: "দিনের জন্য",
    dayOther: "দিনের জন্য",
    giveVerb: "দিন।",
  },
  "gu-IN": {
    heading: "આજનું દવાનું સમયપત્રક",
    nativeVerified: false,
    routes: {
      oral: "મોઢેથી",
      iv: "નસમાં (IV)",
      im: "ઇન્જેક્શનથી (IM)",
      sc: "ત્વચાની નીચે (SC)",
      topical: "ત્વચા પર",
      inhaled: "શ્વાસ દ્વારા",
    },
    foods: {
      before: "ભોજન પહેલાં",
      after: "ભોજન પછી",
      any: "ભોજન સાથે અથવા વગર",
    },
    dayPeriods: {
      morning: "સવારે",
      afternoon: "બપોરે",
      evening: "સાંજે",
      night: "રાત્રે",
    },
    timeLabel: "સમય",
    clockWord: "વાગ્યે",
    dayOne: "દિવસ સુધી",
    dayOther: "દિવસ સુધી",
    giveVerb: "આપો.",
  },
  "kn-IN": {
    heading: "ಇಂದಿನ ಔಷಧ ವೇಳಾಪಟ್ಟಿ",
    nativeVerified: false,
    routes: {
      oral: "ಬಾಯಿಯ ಮೂಲಕ",
      iv: "ಅಭಿಧಮನಿಯ ಮೂಲಕ (IV)",
      im: "ಚುಚ್ಚುಮದ್ದಿನ ಮೂಲಕ (IM)",
      sc: "ಚರ್ಮದ ಕೆಳಗೆ (SC)",
      topical: "ಚರ್ಮದ ಮೇಲೆ",
      inhaled: "ಉಸಿರಿನ ಮೂಲಕ",
    },
    foods: {
      before: "ಊಟಕ್ಕೂ ಮುನ್ನ",
      after: "ಊಟದ ನಂತರ",
      any: "ಊಟದೊಂದಿಗೆ ಅಥವಾ ಇಲ್ಲದೆ",
    },
    dayPeriods: {
      morning: "ಬೆಳಿಗ್ಗೆ",
      afternoon: "ಮಧ್ಯಾಹ್ನ",
      evening: "ಸಂಜೆ",
      night: "ರಾತ್ರಿ",
    },
    timeLabel: "ಸಮಯ",
    clockWord: "ಗಂಟೆಗೆ",
    dayOne: "ದಿನದವರೆಗೆ",
    dayOther: "ದಿನಗಳವರೆಗೆ",
    giveVerb: "ನೀಡಿ.",
  },
  "ml-IN": {
    heading: "ഇന്നത്തെ മരുന്ന് സമയക്രമം",
    nativeVerified: false,
    routes: {
      oral: "വായിലൂടെ",
      iv: "സിരയിലൂടെ (IV)",
      im: "കുത്തിവയ്പ്പിലൂടെ (IM)",
      sc: "തൊലിക്കടിയിൽ (SC)",
      topical: "തൊലിയിൽ",
      inhaled: "ശ്വാസത്തിലൂടെ",
    },
    foods: {
      before: "ഭക്ഷണത്തിന് മുമ്പ്",
      after: "ഭക്ഷണത്തിന് ശേഷം",
      any: "ഭക്ഷണത്തോടൊപ്പം അല്ലെങ്കിൽ ഇല്ലാതെ",
    },
    dayPeriods: {
      morning: "രാവിലെ",
      afternoon: "ഉച്ചയ്ക്ക്",
      evening: "വൈകുന്നേരം",
      night: "രാത്രി",
    },
    timeLabel: "സമയം",
    clockWord: "മണിക്ക്",
    dayOne: "ദിവസത്തേക്ക്",
    dayOther: "ദിവസത്തേക്ക്",
    giveVerb: "നൽകുക.",
  },
  "mr-IN": {
    heading: "आजच्या औषधांचे वेळापत्रक",
    nativeVerified: false,
    routes: {
      oral: "तोंडाने",
      iv: "नसेतून (IV)",
      im: "इंजेक्शनने (IM)",
      sc: "त्वचेखाली (SC)",
      topical: "त्वचेवर",
      inhaled: "श्वासाद्वारे",
    },
    foods: {
      before: "जेवणापूर्वी",
      after: "जेवणानंतर",
      any: "जेवणासोबत किंवा त्याशिवाय",
    },
    dayPeriods: {
      morning: "सकाळी",
      afternoon: "दुपारी",
      evening: "संध्याकाळी",
      night: "रात्री",
    },
    timeLabel: "वेळ",
    clockWord: "वाजता",
    dayOne: "दिवसासाठी",
    dayOther: "दिवसांसाठी",
    giveVerb: "द्या.",
  },
  "od-IN": {
    heading: "ଆଜିର ଔଷଧ ସମୟସୂଚୀ",
    nativeVerified: false,
    routes: {
      oral: "ପାଟିରେ",
      iv: "ଶିରାରେ (IV)",
      im: "ଇଞ୍ଜେକସନ ଦ୍ୱାରା (IM)",
      sc: "ଚର୍ମ ତଳେ (SC)",
      topical: "ଚର୍ମରେ",
      inhaled: "ନିଶ୍ୱାସ ଦ୍ୱାରା",
    },
    foods: {
      before: "ଖାଇବା ପୂର୍ବରୁ",
      after: "ଖାଇବା ପରେ",
      any: "ଖାଇବା ସହିତ କିମ୍ବା ବିନା",
    },
    dayPeriods: {
      morning: "ସକାଳ",
      afternoon: "ମଧ୍ୟାହ୍ନ",
      evening: "ସନ୍ଧ୍ୟା",
      night: "ରାତି",
    },
    timeLabel: "ସମୟ",
    clockWord: "ଟାରେ",
    dayOne: "ଦିନ ପାଇଁ",
    dayOther: "ଦିନ ପାଇଁ",
    giveVerb: "ଦିଅନ୍ତୁ।",
  },
  "pa-IN": {
    heading: "ਅੱਜ ਦੀ ਦਵਾਈ ਸਮਾਂ-ਸੂਚੀ",
    nativeVerified: false,
    routes: {
      oral: "ਮੂੰਹ ਰਾਹੀਂ",
      iv: "ਨਸ ਰਾਹੀਂ (IV)",
      im: "ਟੀਕੇ ਰਾਹੀਂ (IM)",
      sc: "ਚਮੜੀ ਦੇ ਹੇਠਾਂ (SC)",
      topical: "ਚਮੜੀ ਉੱਤੇ",
      inhaled: "ਸਾਹ ਰਾਹੀਂ",
    },
    foods: {
      before: "ਖਾਣੇ ਤੋਂ ਪਹਿਲਾਂ",
      after: "ਖਾਣੇ ਤੋਂ ਬਾਅਦ",
      any: "ਖਾਣੇ ਨਾਲ ਜਾਂ ਬਿਨਾਂ",
    },
    dayPeriods: {
      morning: "ਸਵੇਰੇ",
      afternoon: "ਦੁਪਹਿਰ",
      evening: "ਸ਼ਾਮ",
      night: "ਰਾਤ",
    },
    timeLabel: "ਸਮਾਂ",
    clockWord: "ਵਜੇ",
    dayOne: "ਦਿਨ ਲਈ",
    dayOther: "ਦਿਨਾਂ ਲਈ",
    giveVerb: "ਦਿਓ।",
  },
  "ta-IN": {
    heading: "இன்றைய மருந்து அட்டவணை",
    nativeVerified: false,
    routes: {
      oral: "வாய் வழியாக",
      iv: "நரம்பு வழியாக (IV)",
      im: "ஊசி வழியாக (IM)",
      sc: "தோலுக்கு அடியில் (SC)",
      topical: "தோலின் மேல்",
      inhaled: "மூச்சு வழியாக",
    },
    foods: {
      before: "உணவுக்கு முன்",
      after: "உணவுக்குப் பின்",
      any: "உணவுடன் அல்லது உணவின்றி",
    },
    dayPeriods: {
      morning: "காலை",
      afternoon: "மதியம்",
      evening: "மாலை",
      night: "இரவு",
    },
    timeLabel: "நேரம்",
    clockWord: "மணிக்கு",
    dayOne: "நாளுக்கு",
    dayOther: "நாட்களுக்கு",
    giveVerb: "கொடுக்கவும்.",
  },
  "te-IN": {
    heading: "నేటి మందుల సమయ పట్టిక",
    nativeVerified: false,
    routes: {
      oral: "నోటి ద్వారా",
      iv: "సిర ద్వారా (IV)",
      im: "ఇంజెక్షన్ ద్వారా (IM)",
      sc: "చర్మం కింద (SC)",
      topical: "చర్మంపై",
      inhaled: "శ్వాస ద్వారా",
    },
    foods: {
      before: "భోజనానికి ముందు",
      after: "భోజనం తర్వాత",
      any: "భోజనంతో పాటు లేదా లేకుండా",
    },
    dayPeriods: {
      morning: "ఉదయం",
      afternoon: "మధ్యాహ్నం",
      evening: "సాయంత్రం",
      night: "రాత్రి",
    },
    timeLabel: "సమయం",
    clockWord: "గంటలకు",
    dayOne: "రోజు పాటు",
    dayOther: "రోజుల పాటు",
    giveVerb: "ఇవ్వండి.",
  },
};

function resolveFoodLabel(config: TemplateConfig, food: string): string {
  if (food === "before") return config.foods.before;
  if (food === "after") return config.foods.after;
  return config.foods.any;
}

function resolveRouteLabel(config: TemplateConfig, route: string): string {
  const lower = route.trim().toLowerCase() as RouteKey;
  return config.routes[lower] ?? route.trim();
}

function getDayPeriod(time: string): DayPeriodKey | null {
  const match = /^([01]\d|2[0-3]):[0-5]\d$/.exec(time.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  if (hour >= 4 && hour < 12) return "morning";
  if (hour >= 12 && hour < 16) return "afternoon";
  if (hour >= 16 && hour < 20) return "evening";
  return "night";
}

function formatTimes(
  language: SupportedLanguage,
  config: TemplateConfig,
  times: string[],
): string {
  return times
    .map((raw) => {
      const time = raw.trim();
      const period = getDayPeriod(time);
      if (language === "en-IN") {
        return period ? `${time} ${config.dayPeriods[period]}` : time;
      }
      const prefix = period ? `${config.dayPeriods[period]} ` : "";
      return `${prefix}${time} ${config.clockWord}`;
    })
    .join(", ");
}

function renderDoseLine(
  language: SupportedLanguage,
  config: TemplateConfig,
  order: TemplateOrder,
): string {
  const drug = order.drug_name.trim();
  const dose = order.dose.trim();
  const route = resolveRouteLabel(config, order.route);
  const food = resolveFoodLabel(config, order.food);
  const times = formatTimes(language, config, order.times);
  const dayPhrase = order.days === 1 ? config.dayOne : config.dayOther;

  if (language === "en-IN") {
    return `Give ${drug} ${dose} ${route} ${food} ${config.timeLabel} ${times} for ${order.days} ${dayPhrase}.`;
  }

  return `${drug} ${dose} ${route}, ${food}, ${config.timeLabel} ${times}, ${order.days} ${dayPhrase} ${config.giveVerb}`;
}

const TEMPLATES: Partial<Record<SupportedLanguage, LanguageTemplate>> = Object.fromEntries(
  Object.entries(TEMPLATE_CONFIGS).map(([lang, config]) => {
    const language = lang as SupportedLanguage;
    return [
      language,
      {
        language,
        heading: config.heading,
        nativeVerified: config.nativeVerified,
        renderDoseLine: (order: TemplateOrder) => renderDoseLine(language, config, order),
      },
    ];
  }),
) as Partial<Record<SupportedLanguage, LanguageTemplate>>;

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
  return TEMPLATES[language] ?? TEMPLATES["en-IN"]!;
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
