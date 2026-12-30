// محرك الترجمة: يدعم Google Cloud API الرسمي + بديل Google Translate الفوري
const GOOGLE_API_KEY = process.env.GOOGLE_TRANSLATE_API_KEY || "";

async function translateWithGoogleOfficial(text, sourceLang, targetLang) {
  const url = `https://googleapis.com{encodeURIComponent(GOOGLE_API_KEY)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: text,
      source: sourceLang,
      target: targetLang,
      format: "text"
    }),
    signal: AbortSignal.timeout(6000)
  });

  if (!res.ok) throw new Error(`Google API HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.data?.translations?.[0]?.translatedText;
  if (!translated) throw new Error("Empty translation from Google API");
  return translated;
}

async function translateWithGoogleFree(text, sourceLang, targetLang) {
  const url = `https://googleapis.com{encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Google Free HTTP ${res.status}`);
  const data = await res.json();
  // تجميع جميع الأسطر والجمل المترجمة بالكامل
  const translated = Array.isArray(data?.[0])
    ? data[0].map((item) => item?.[0] || "").join("")
    : "";
  if (!translated) throw new Error("Empty translation");
  return translated;
}

async function translateText(text, sourceLang, targetLang) {
  const start = Date.now();
  const clean = String(text || "").trim();

  if (!clean || sourceLang === targetLang) {
    return {
      translated: clean,
      provider: "none",
      latencyMs: Date.now() - start
    };
  }

  // 1. المحاولة الأولى: مفتاح Google الرسمي (إذا تم وضعه)
  if (GOOGLE_API_KEY) {
    try {
      const translated = await translateWithGoogleOfficial(clean, sourceLang, targetLang);
      return {
        translated,
        provider: "Google Cloud API",
        latencyMs: Date.now() - start
      };
    } catch (err) {
      console.error("Google Official API error:", err.message);
    }
  }

  // 2. المحاولة الثانية: محرك Google Translate الفوري (يعمل بدون مفتاح لكل كلمة وسطر)
  try {
    const translated = await translateWithGoogleFree(clean, sourceLang, targetLang);
    return {
      translated,
      provider: "Google Translate",
      latencyMs: Date.now() - start
    };
  } catch (err) {
    console.error("Google Free Translate error:", err.message);
    return {
      translated: `[تعذرت الترجمة] ${clean}`,
      provider: "fallback",
      latencyMs: Date.now() - start
    };
  }
}

module.exports = { translateText };
