const glossary = require("./glossary");
const cache = new Map();

// عبارات وتحيات تُحفظ كما هي لتجنب تشويهها
const PRESERVE_EXACT = new Map([
  ["السلام عليكم", "السلام عليكم"],
  ["السلام عليكم ورحمة الله وبركاته", "السلام عليكم ورحمة الله وبركاته"],
  ["وعليكم السلام", "وعليكم السلام"],
  ["وعليكم السلام ورحمة الله وبركاته", "وعليكم السلام ورحمة الله وبركاته"]
]);

function normalizeGreeting(text) {
  return text.replace(/\s+/g, " ").trim();
}

async function translateText(text, sourceLang, targetLang) {
  const clean = (text || "").trim();
  const start = Date.now();
  const done = (translated, provider) => ({
    translated,
    provider,
    latencyMs: Date.now() - start
  });

  if (!clean || sourceLang === targetLang) return done(clean, "none");

  const normalized = normalizeGreeting(clean);
  if (PRESERVE_EXACT.has(normalized)) {
    return done(PRESERVE_EXACT.get(normalized), "preserved");
  }

  const term = glossary.exact(clean, sourceLang, targetLang);
  if (term) return done(term, "glossary");

  const key = `${sourceLang}|${targetLang}|${clean}`;
  if (cache.has(key)) return done(cache.get(key), "cache");

  const greet =
    sourceLang === "ar" &&
    targetLang === "de" &&
    {
      "مرحبا": "Hallo",
      "شكرا": "Danke",
      "شكراً": "Danke",
      "شكرا لك": "Vielen Dank",
      "كيف حالك": "Wie geht es dir?",
      "كيف حالك؟": "Wie geht es dir?"
    }[clean];
  if (greet) return done(greet, "glossary");

  const post = async (url, headers, body) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000)
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };

  const { DEEPL_API_KEY, DEEPL_API_URL, GOOGLE_TRANSLATE_API_KEY } = process.env;

  if (DEEPL_API_KEY) {
    try {
      const d = await post(
        DEEPL_API_URL || "https://api-free.deepl.com/v2/translate",
        { Authorization: `DeepL-Auth-Key ${DEEPL_API_KEY}` },
        {
          text: [clean],
          source_lang: sourceLang.toUpperCase(),
          target_lang: targetLang.toUpperCase()
        }
      );
      const out = d.translations?.[0]?.text;
      if (out) {
        if (cache.size > 1000) cache.clear();
        cache.set(key, out);
        return done(out, "deepl");
      }
    } catch (err) {
      console.error("DeepL:", err.message);
    }
  }

  if (GOOGLE_TRANSLATE_API_KEY) {
    try {
      const d = await post(
        "https://translation.googleapis.com/language/translate/v2",
        { "X-goog-api-key": GOOGLE_TRANSLATE_API_KEY },
        { q: clean, source: sourceLang, target: targetLang, format: "text" }
      );
      const out = d.data?.translations?.[0]?.translatedText;
      if (out) {
        if (cache.size > 1000) cache.clear();
        cache.set(key, out);
        return done(out, "google-translate");
      }
    } catch (err) {
      console.error("Google:", err.message);
    }
  }

  try {
    const code = (c) => (c === "zh" ? "zh-CN" : c);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${code(sourceLang)}|${code(targetLang)}`;
    const data = await (await fetch(url, { signal: AbortSignal.timeout(5000) })).json();
    const out = data?.responseData?.translatedText;
    if (Number(data.responseStatus) === 200 && out) {
      if (cache.size > 1000) cache.clear();
      cache.set(key, out);
      return done(out, "mymemory-api");
    }
  } catch (err) {
    console.error("Translation:", err.message);
  }

  if (process.env.LIBRETRANSLATE_URL) {
    try {
      const r = await fetch(`${process.env.LIBRETRANSLATE_URL}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          q: clean,
          source: sourceLang,
          target: targetLang,
          api_key: process.env.LIBRETRANSLATE_KEY
        })
      });
      const out = (await r.json()).translatedText;
      if (out) return done(out, "libretranslate");
    } catch (err) {
      console.error("LibreTranslate:", err.message);
    }
  }

  return done(`[تعذرت الترجمة]: ${clean}`, "fallback");
}

module.exports = { translateText };
