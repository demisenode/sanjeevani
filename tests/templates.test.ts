import assert from "node:assert/strict";
import test from "node:test";
import { SUPPORTED_LANGUAGES } from "../lib/constants";
import {
  getTemplate,
  hasNativeTemplate,
  renderDoseLines,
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

// Expected wording is kept separate from the renderers.
const durationWords = {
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

test("en-IN template renders confirmed DB fields verbatim with international digits", () => {
  const [line] = renderDoseLines([sampleOrder], "en-IN");
  assert.equal(
    line,
    "Give Paracetamol 500 mg by mouth after food at 08:00, 20:00 for 5 days.",
  );
});

test("hi-IN template preserves drug name, dose, times, and days verbatim", () => {
  const [line] = renderDoseLines([sampleOrder], "hi-IN");
  assert.ok(line.includes("Paracetamol"));
  assert.ok(line.includes("500 mg"));
  assert.ok(line.includes("08:00, 20:00"));
  assert.ok(line.includes("5 दिन"));
});

test("ta-IN template preserves drug name, dose, times, and days verbatim", () => {
  const [line] = renderDoseLines([sampleOrder], "ta-IN");
  assert.ok(line.includes("Paracetamol"));
  assert.ok(line.includes("500 mg"));
  assert.ok(line.includes("08:00, 20:00"));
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
    assert.ok(line.includes("08:00, 20:00"), `${language} should preserve times with ASCII digits`);
    assert.ok(line.includes(` 5 ${durationWords[language]}`), `${language} should preserve day count with ASCII digits`);
    assert.ok(!line.includes("Give "), `${language} should not fall back to English`);
  }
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
        assert.ok(line.includes("08:00, 20:00"));
        const labels = expectedLabels[language];
        const routeLabel = labels.routes[routeIndex];
        const foodLabel = labels.foods[foodIndex];
        const expectedPhrase = language === "en-IN"
          ? `500 mg ${routeLabel} ${foodLabel} at `
          : `500 mg ${routeLabel}, ${foodLabel}, `;
        assert.ok(line.includes(expectedPhrase), `${language}: ${route}/${food} should render ${expectedPhrase}`);
        const duration = language === "en-IN" ? "for 1 day." : ` 1 ${durationWords[language]} `;
        assert.ok(line.includes(duration), `${language} should render a one-day duration`);
      }
    }
  }
});
