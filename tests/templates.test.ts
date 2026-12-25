import assert from "node:assert/strict";
import test from "node:test";
import { SUPPORTED_LANGUAGES } from "../lib/constants";
import {
  getTemplate,
  hasNativeTemplate,
  renderDoseLines,
  renderFullSchedule,
  supportedTemplateLanguages,
} from "../lib/templates";

const sampleOrder = {
  drug_name: "Paracetamol",
  dose: "500 mg",
  route: "Oral",
  times: ["08:00", "20:00"],
  food: "after",
  days: 5,
};

const secondOrder = {
  drug_name: "Amoxicillin",
  dose: "250 mg",
  route: "IV",
  times: ["09:00"],
  food: "before",
  days: 1,
};

// Expected wording is kept separate from the renderers.
const singularDurationWords = {
  "bn-IN": "দিনের জন্য",
  "en-IN": "day",
  "gu-IN": "દિવસ સુધી",
  "hi-IN": "दिन तक",
  "kn-IN": "ದಿನದವರೆಗೆ",
  "ml-IN": "ദിവസത്തേക്ക്",
  "mr-IN": "दिवसासाठी",
  "od-IN": "ଦିନ ପାଇଁ",
  "pa-IN": "ਦਿਨ ਲਈ",
  "ta-IN": "நாளுக்கு",
  "te-IN": "రోజు పాటు",
} as const;

const pluralDurationWords = {
  "bn-IN": "দিনের জন্য",
  "en-IN": "days",
  "gu-IN": "દિવસ સુધી",
  "hi-IN": "दिन तक",
  "kn-IN": "ದಿನಗಳವರೆಗೆ",
  "ml-IN": "ദിവസത്തേക്ക്",
  "mr-IN": "दिवसांसाठी",
  "od-IN": "ଦିନ ପାଇଁ",
  "pa-IN": "ਦਿਨਾਂ ਲਈ",
  "ta-IN": "நாட்களுக்கு",
  "te-IN": "రోజుల పాటు",
} as const;

const clockWords = {
  "bn-IN": "টায়",
  "gu-IN": "વાગ્યે",
  "hi-IN": "बजे",
  "kn-IN": "ಗಂಟೆಗೆ",
  "ml-IN": "മണിക്ക്",
  "mr-IN": "वाजता",
  "od-IN": "ଟାରେ",
  "pa-IN": "ਵਜੇ",
  "ta-IN": "மணிக்கு",
  "te-IN": "గంటలకు",
} as const;

const expectedLabels = {
  "bn-IN": {
    routes: ["মুখে", "শিরায় (IV)", "ইঞ্জেকশনে (IM)", "ত্বকের নিচে (SC)", "ত্বকে", "শ্বাসের মাধ্যমে"],
    foods: ["খাবারের আগে", "খাবারের পরে", "খাবারের সাথে বা ছাড়া"],
  },
  "en-IN": {
    routes: ["by mouth", "by IV", "by injection (IM)", "under the skin (SC)", "on the skin", "by inhaler"],
    foods: ["before food", "after food", "with or without food"],
  },
  "gu-IN": {
    routes: ["મોઢેથી", "નસમાં (IV)", "ઇન્જેક્શનથી (IM)", "ત્વચાની નીચે (SC)", "ત્વચા પર", "શ્વાસ દ્વારા"],
    foods: ["ભોજન પહેલાં", "ભોજન પછી", "ભોજન સાથે અથવા વગર"],
  },
  "hi-IN": {
    routes: ["मुंह से", "नस में (IV)", "इंजेक्शन से (IM)", "त्वचा के नीचे (SC)", "त्वचा पर", "सांस के द्वारा"],
    foods: ["खाना खाने से पहले", "खाना खाने के बाद", "खाने के साथ या बिना"],
  },
  "kn-IN": {
    routes: ["ಬಾಯಿಯ ಮೂಲಕ", "ಅಭಿಧಮನಿಯ ಮೂಲಕ (IV)", "ಚುಚ್ಚುಮದ್ದಿನ ಮೂಲಕ (IM)", "ಚರ್ಮದ ಕೆಳಗೆ (SC)", "ಚರ್ಮದ ಮೇಲೆ", "ಉಸಿರಿನ ಮೂಲಕ"],
    foods: ["ಊಟಕ್ಕೂ ಮುನ್ನ", "ಊಟದ ನಂತರ", "ಊಟದೊಂದಿಗೆ ಅಥವಾ ಇಲ್ಲದೆ"],
  },
  "ml-IN": {
    routes: ["വായിലൂടെ", "സിരയിലൂടെ (IV)", "കുത്തിവയ്പ്പിലൂടെ (IM)", "തൊലിക്കടിയിൽ (SC)", "തൊലിയിൽ", "ശ്വാസത്തിലൂടെ"],
    foods: ["ഭക്ഷണത്തിന് മുമ്പ്", "ഭക്ഷണത്തിന് ശേഷം", "ഭക്ഷണത്തോടൊപ്പം അല്ലെങ്കിൽ ഇല്ലാതെ"],
  },
  "mr-IN": {
    routes: ["तोंडाने", "नसेतून (IV)", "इंजेक्शनने (IM)", "त्वचेखाली (SC)", "त्वचेवर", "श्वासाद्वारे"],
    foods: ["जेवणापूर्वी", "जेवणानंतर", "जेवणासोबत किंवा त्याशिवाय"],
  },
  "od-IN": {
    routes: ["ପାଟିରେ", "ଶିରାରେ (IV)", "ଇଞ୍ଜେକସନ ଦ୍ୱାରା (IM)", "ଚର୍ମ ତଳେ (SC)", "ଚର୍ମରେ", "ନିଶ୍ୱାସ ଦ୍ୱାରା"],
    foods: ["ଖାଇବା ପୂର୍ବରୁ", "ଖାଇବା ପରେ", "ଖାଇବା ସହିତ କିମ୍ବା ବିନା"],
  },
  "pa-IN": {
    routes: ["ਮੂੰਹ ਰਾਹੀਂ", "ਨਸ ਰਾਹੀਂ (IV)", "ਟੀਕੇ ਰਾਹੀਂ (IM)", "ਚਮੜੀ ਦੇ ਹੇਠਾਂ (SC)", "ਚਮੜੀ ਉੱਤੇ", "ਸਾਹ ਰਾਹੀਂ"],
    foods: ["ਖਾਣੇ ਤੋਂ ਪਹਿਲਾਂ", "ਖਾਣੇ ਤੋਂ ਬਾਅਦ", "ਖਾਣੇ ਨਾਲ ਜਾਂ ਬਿਨਾਂ"],
  },
  "ta-IN": {
    routes: ["வாய் வழியாக", "நரம்பு வழியாக (IV)", "ஊசி வழியாக (IM)", "தோலுக்கு அடியில் (SC)", "தோலின் மேல்", "மூச்சு வழியாக"],
    foods: ["உணவுக்கு முன்", "உணவுக்குப் பின்", "உணவுடன் அல்லது உணவின்றி"],
  },
  "te-IN": {
    routes: ["నోటి ద్వారా", "సిర ద్వారా (IV)", "ఇంజెక్షన్ ద్వారా (IM)", "చర్మం కింద (SC)", "చర్మంపై", "శ్వాస ద్వారా"],
    foods: ["భోజనానికి ముందు", "భోజనం తర్వాత", "భోజనంతో పాటు లేదా లేకుండా"],
  },
} as const;

const morningWords = {
  "bn-IN": "সকাল",
  "gu-IN": "સવારે",
  "hi-IN": "सुबह",
  "kn-IN": "ಬೆಳಿಗ್ಗೆ",
  "ml-IN": "രാവിലെ",
  "mr-IN": "सकाळी",
  "od-IN": "ସକାଳ",
  "pa-IN": "ਸਵੇਰੇ",
  "ta-IN": "காலை",
  "te-IN": "ఉదయం",
} as const;

const nightWords = {
  "bn-IN": "রাত",
  "gu-IN": "રાત્રે",
  "hi-IN": "रात",
  "kn-IN": "ರಾತ್ರಿ",
  "ml-IN": "രാത്രി",
  "mr-IN": "रात्री",
  "od-IN": "ରାତି",
  "pa-IN": "ਰਾਤ",
  "ta-IN": "இரவு",
  "te-IN": "రాత్రి",
} as const;

test("en-IN template renders confirmed DB fields verbatim with day-period labels", () => {
  const [line] = renderDoseLines([sampleOrder], "en-IN");
  assert.equal(
    line,
    "Give Paracetamol 500 mg by mouth after food at 08:00 in the morning, 20:00 at night for 5 days.",
  );
});

test("hi-IN template preserves drug name, dose, times with day-period labels, and days verbatim", () => {
  const [line] = renderDoseLines([sampleOrder], "hi-IN");
  assert.ok(line.includes("Paracetamol"));
  assert.ok(line.includes("500 mg"));
  assert.ok(line.includes("सुबह 08:00 बजे, रात 20:00 बजे,"));
  assert.ok(line.includes("5 दिन तक"));
});

test("ta-IN template preserves drug name, dose, times with day-period labels, and days verbatim", () => {
  const [line] = renderDoseLines([sampleOrder], "ta-IN");
  assert.ok(line.includes("Paracetamol"));
  assert.ok(line.includes("500 mg"));
  assert.ok(line.includes("காலை 08:00 மணிக்கு, இரவு 20:00 மணிக்கு,"));
  assert.ok(line.includes("5 நாட்களுக்கு"));
});

test("all 8 additional languages have fixed templates preserving confirmed fields verbatim", () => {
  const additional = ["bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "te-IN"] as const;
  for (const language of additional) {
    assert.equal(hasNativeTemplate(language), true, `${language} should have a template`);
    const template = getTemplate(language);
    assert.equal(template.language, language);
    assert.ok(template.heading.length > 0, `${language} heading should not be empty`);

    const [line] = renderDoseLines([sampleOrder], language);
    assert.ok(line.includes("Paracetamol"), `${language} should preserve drug name`);
    assert.ok(line.includes("500 mg"), `${language} should preserve dose`);
    assert.ok(
      line.includes(`${morningWords[language]} 08:00 ${clockWords[language]}, ${nightWords[language]} 20:00 ${clockWords[language]},`),
      `${language} should preserve times with day-period labels, clock word, and ASCII digits`,
    );
    assert.ok(
      line.includes(` 5 ${pluralDurationWords[language]}`),
      `${language} should preserve day count with ASCII digits`,
    );
    assert.ok(!line.includes("Give "), `${language} should not fall back to English`);
  }
});

test("day-period buckets cover morning, afternoon, evening, and night", () => {
  const [enLine] = renderDoseLines(
    [{ ...sampleOrder, times: ["02:00", "08:00", "14:00", "18:00", "20:00"] }],
    "en-IN",
  );
  assert.ok(enLine.includes("02:00 at night"));
  assert.ok(enLine.includes("08:00 in the morning"));
  assert.ok(enLine.includes("14:00 in the afternoon"));
  assert.ok(enLine.includes("18:00 in the evening"));
  assert.ok(enLine.includes("20:00 at night"));

  const [hiLine] = renderDoseLines(
    [{ ...sampleOrder, times: ["02:00", "08:00", "14:00", "18:00", "20:00"] }],
    "hi-IN",
  );
  assert.ok(hiLine.includes("रात 02:00 बजे"));
  assert.ok(hiLine.includes("सुबह 08:00 बजे"));
  assert.ok(hiLine.includes("दोपहर 14:00 बजे"));
  assert.ok(hiLine.includes("शाम 18:00 बजे"));
  assert.ok(hiLine.includes("रात 20:00 बजे"));
});

test("every supported language has a fixed template and no unreviewed fallback is needed", () => {
  assert.deepEqual(supportedTemplateLanguages(), [...SUPPORTED_LANGUAGES]);
  for (const language of SUPPORTED_LANGUAGES) {
    assert.equal(hasNativeTemplate(language), true);
    assert.equal(getTemplate(language).language, language);
  }
});

test("route and food labels render for every language", () => {
  const routes = ["Oral", "IV", "IM", "SC", "Topical", "Inhaled"];
  const foods = ["before", "after", "any"];
  for (const language of SUPPORTED_LANGUAGES) {
    for (const [routeIndex, route] of routes.entries()) {
      for (const [foodIndex, food] of foods.entries()) {
        const [line] = renderDoseLines(
          [{ ...sampleOrder, route, food, days: 1 }],
          language,
        );
        assert.ok(line.includes("Paracetamol"));
        assert.ok(line.includes("500 mg"));
        assert.ok(line.includes("08:00"));
        assert.ok(line.includes("20:00"));
        const labels = expectedLabels[language];
        const routeLabel = labels.routes[routeIndex];
        const foodLabel = labels.foods[foodIndex];
        const expectedPhrase = language === "en-IN"
          ? `500 mg ${routeLabel} ${foodLabel} at `
          : `500 mg ${routeLabel}, ${foodLabel}, `;
        assert.ok(line.includes(expectedPhrase), `${language}: ${route}/${food} should render ${expectedPhrase}`);
        const duration = language === "en-IN"
          ? "for 1 day."
          : ` 1 ${singularDurationWords[language]} `;
        assert.ok(line.includes(duration), `${language} should render a one-day duration`);
      }
    }
  }
});

test("singular days === 1 vs plural days > 1 formatting across all languages", () => {
  for (const language of SUPPORTED_LANGUAGES) {
    const [oneDay] = renderDoseLines([{ ...sampleOrder, days: 1 }], language);
    const [fiveDays] = renderDoseLines([{ ...sampleOrder, days: 5 }], language);

    if (language === "en-IN") {
      assert.ok(oneDay.endsWith("for 1 day."), `${language} singular should end with 'for 1 day.'`);
      assert.ok(fiveDays.endsWith("for 5 days."), `${language} plural should end with 'for 5 days.'`);
    } else {
      assert.ok(
        oneDay.includes(` 1 ${singularDurationWords[language]} `),
        `${language} singular should include '${singularDurationWords[language]}'`,
      );
      assert.ok(
        fiveDays.includes(` 5 ${pluralDurationWords[language]} `),
        `${language} plural should include '${pluralDurationWords[language]}'`,
      );
    }
  }
});

test("unknown route falls back to trimmed route string across all languages", () => {
  for (const language of SUPPORTED_LANGUAGES) {
    const [line] = renderDoseLines(
      [{ ...sampleOrder, route: "  Sublingual  " }],
      language,
    );
    assert.ok(line.includes("Sublingual"), `${language} should preserve unknown route trimmed`);
    assert.ok(!line.includes("  Sublingual  "), `${language} should trim unknown route`);
  }
});

test("renderFullSchedule joins multiple orders with newlines", () => {
  for (const language of SUPPORTED_LANGUAGES) {
    const lines = renderDoseLines([sampleOrder, secondOrder], language);
    const full = renderFullSchedule([sampleOrder, secondOrder], language);
    assert.equal(lines.length, 2);
    assert.equal(full, `${lines[0]}\n${lines[1]}`);
    assert.ok(lines[0].includes("Paracetamol"));
    assert.ok(lines[1].includes("Amoxicillin"));
  }
});
