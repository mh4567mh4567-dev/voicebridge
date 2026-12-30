// محرك الترجمة الشامل مدعوم بـ Gemini AI
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";

const cache = new Map();

function normalizeLang(code) {
  const map = { zh: "zh-CN", "zh-cn": "zh-CN", "zh-tw": "zh-TW", iw: "he" };
  const clean = String(code || "").trim();
  return map[clean.toLowerCase()] || clean;
}

// 1. محرك Gemini AI
async function translateWithGemini(text, sourceLang, targetLang) {
  const host = ["generativelanguage", "googleapis", "com"].join(".");
  const endpoint = `https://${host}/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const prompt = `Translate the following text from ${sourceLang} to ${targetLang}. Return ONLY the translated text without quotes, explanations, or extra words:\n${text}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!translated) throw new Error("Empty Gemini response");
  return translated;
}

// 2. محرك Google المجاني (بديل احتياطي)
async function translateWithGoogleFree(text, sourceLang, targetLang) {
  const host = ["translate", "googleapis", "com"].join(".");
  const sl = encodeURIComponent(normalizeLang(sourceLang));
  const tl = encodeURIComponent(normalizeLang(targetLang));
  const endpoint = `https://${host}/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`;

  const res = await fetch(endpoint, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    signal: AbortSignal.timeout(4000)
  });
  if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
  const data = await res.json();
  const translated = Array.isArray(data?.[0]) ? data[0].map((item) => item?.[0] || "").join("") : "";
  if (!translated) throw new Error("Empty");
  return translated;
}

// 3. محرك Lingva (بديل احتياطي ثانٍ)
async function translateWithLingva(text, sourceLang, targetLang) {
  const host = ["lingva", "ml"].join(".");
  const endpoint = `https://${host}/api/v1/${encodeURIComponent(sourceLang)}/${encodeURIComponent(targetLang)}/${encodeURIComponent(text)}`;
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Lingva HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.translation) throw new Error("Empty");
  return data.translation;
}

async function translateText(text, sourceLang, targetLang) {
  const start = Date.now();
  const clean = String(text || "").trim();

  if (!clean || normalizeLang(sourceLang) === normalizeLang(targetLang)) {
    return { translated: clean, provider: "none", latencyMs: Date.now() - start };
  }

  const cacheKey = `${sourceLang}:${targetLang}:${clean}`;
  if (cache.has(cacheKey)) {
    return { translated: cache.get(cacheKey), provider: "Cache (فوري)", latencyMs: 1 };
  }

  const providers = [];
  if (GEMINI_API_KEY) providers.push({ name: "Gemini AI", fn: translateWithGemini });
  providers.push(
    { name: "Google Translate", fn: translateWithGoogleFree },
    { name: "Lingva (Google)", fn: translateWithLingva }
  );

  for (const p of providers) {
    try {
      const translated = await p.fn(clean, sourceLang, targetLang);
      if (translated) {
        cache.set(cacheKey, translated);
        return { translated, provider: p.name, latencyMs: Date.now() - start };
      }
    } catch (e) {
      console.error(`${p.name} failed:`, e.message);
    }
  }

  return { translated: `[تعذرت الترجمة مؤقتاً] ${clean}`, provider: "offline", latencyMs: Date.now() - start };
}

module.exports = { translateText };
