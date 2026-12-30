const GOOGLE_API_KEY = process.env.GOOGLE_TRANSLATE_API_KEY || "";

function normalizeLang(code) {
  const map = { zh: "zh-CN", "zh-cn": "zh-CN", "zh-tw": "zh-TW", iw: "he" };
  const clean = String(code || "").trim();
  return map[clean.toLowerCase()] || clean;
}

async function translateWithGoogleFree(text, sourceLang, targetLang) {
  const host = ["translate", "googleapis", "com"].join(".");
  const sl = encodeURIComponent(normalizeLang(sourceLang));
  const tl = encodeURIComponent(normalizeLang(targetLang));
  const q = encodeURIComponent(text);
  const endpoint = `https://${host}/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${q}`;

  const res = await fetch(endpoint, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const translated = Array.isArray(data?.[0]) ? data[0].map((item) => item?.[0] || "").join("") : "";
  if (!translated) throw new Error("Empty");
  return translated;
}

async function translateWithMyMemory(text, sourceLang, targetLang) {
  const host = ["api", "mymemory", "translated", "net"].join(".");
  const pair = `${encodeURIComponent(sourceLang)}|${encodeURIComponent(targetLang)}`;
  const endpoint = `https://${host}/get?q=${encodeURIComponent(text)}&langpair=${pair}`;

  const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.responseData?.translatedText;
  if (!translated) throw new Error("Empty");
  return translated;
}

async function translateText(text, sourceLang, targetLang) {
  const start = Date.now();
  const clean = String(text || "").trim();

  if (!clean || normalizeLang(sourceLang) === normalizeLang(targetLang)) {
    return { translated: clean, provider: "same_lang", latencyMs: Date.now() - start };
  }

  // 1. محرك جوجل
  try {
    const translated = await translateWithGoogleFree(clean, sourceLang, targetLang);
    return { translated, provider: "Google Translate", latencyMs: Date.now() - start };
  } catch (e) {
    console.error("Google error:", e.message);
  }

  // 2. محرك بديل احتياطي (MyMemory) إذا تعذر جوجل
  try {
    const translated = await translateWithMyMemory(clean, sourceLang, targetLang);
    return { translated, provider: "MyMemory", latencyMs: Date.now() - start };
  } catch (e) {
    console.error("MyMemory error:", e.message);
    return { translated: `[خطأ اتصال: ${e.message}] ${clean}`, provider: "error", latencyMs: Date.now() - start };
  }
}

module.exports = { translateText };
