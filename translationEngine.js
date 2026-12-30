// محرك الترجمة الشامل لجميع اللغات المضافة
const GOOGLE_API_KEY = process.env.GOOGLE_TRANSLATE_API_KEY || "";

// توحيد رموز اللغات لتتوافق 100% مع خوادم جوجل
function normalizeLang(code) {
  const map = {
    zh: "zh-CN",
    "zh-cn": "zh-CN",
    "zh-tw": "zh-TW",
    iw: "he"
  };
  const clean = String(code || "").trim();
  return map[clean.toLowerCase()] || clean;
}

async function translateWithGoogleOfficial(text, sourceLang, targetLang) {
  const endpoint = "https://googleapis.com" + encodeURIComponent(GOOGLE_API_KEY);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: text,
      source: normalizeLang(sourceLang),
      target: normalizeLang(targetLang),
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
  const sl = encodeURIComponent(normalizeLang(sourceLang));
  const tl = encodeURIComponent(normalizeLang(targetLang));
  const q = encodeURIComponent(text);
  const endpoint = "https://googleapis.com" + sl + "&tl=" + tl + "&dt=t&q=" + q;

  const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Google Free HTTP ${res.status}`);
  const data = await res.json();

  const translated = Array.isArray(data?.[0])
    ? data[0].map((item) => item?.[0] || "").join("")
    : "";
  if (!translated) throw new Error("Empty translation");
  return translated;
}

async function translateText(text, sourceLang, targetLang) {
  const start = Date.now();
  const clean = String(text || "").trim();

  if (!clean || normalizeLang(sourceLang) === normalizeLang(targetLang)) {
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

  // 2. المحاولة الثانية: محرك Google Translate الفوري لجميع اللغات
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
