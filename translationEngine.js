const cache = new Map();

function normalizeLang(code) {
  const map = { zh: "zh-Hans", "zh-cn": "zh-Hans", "zh-tw": "zh-Hant", iw: "he" };
  const clean = String(code || "").trim();
  return map[clean.toLowerCase()] || clean;
}

// 1. محرك Microsoft Translator (يعمل مجاناً وبسرعة فائقة على Render بدون حظر)
async function translateWithMicrosoft(text, sourceLang, targetLang) {
  const authHost = ["edge", "microsoft", "com"].join(".");
  const tokenRes = await fetch(`https://${authHost}/translate/auth`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    signal: AbortSignal.timeout(5000)
  });
  if (!tokenRes.ok) throw new Error(`Auth ${tokenRes.status}`);
  const token = await tokenRes.text();

  const apiHost = ["api-edge", "cognitive", "microsofttranslator", "com"].join(".");
  const to = encodeURIComponent(normalizeLang(targetLang));
  const from = encodeURIComponent(normalizeLang(sourceLang));
  const res = await fetch(`https://${apiHost}/translate?from=${from}&to=${to}&api-version=3.0&includeSentenceLength=true`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify([{ Text: text }]),
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`MS ${res.status}`);
  const data = await res.json();
  const translated = data?.[0]?.translations?.[0]?.text;
  if (!translated) throw new Error("Empty");
  return translated;
}

// 2. محرك Yandex / SimplyTranslate (بديل احتياطي مجاني مفتوح)
async function translateWithSimply(text, sourceLang, targetLang) {
  const host = ["simplytranslate", "org"].join(".");
  const endpoint = `https://${host}/api/translate/?engine=google&from=${encodeURIComponent(sourceLang)}&to=${encodeURIComponent(targetLang)}&text=${encodeURIComponent(text)}`;
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Simply ${res.status}`);
  const data = await res.json();
  if (!data?.["translated-text"]) throw new Error("Empty");
  return data["translated-text"];
}

async function translateText(text, sourceLang, targetLang) {
  const start = Date.now();
  const clean = String(text || "").trim();

  if (!clean || sourceLang === targetLang) {
    return { translated: clean, provider: "none", latencyMs: Date.now() - start };
  }

  const cacheKey = `${sourceLang}:${targetLang}:${clean}`;
  if (cache.has(cacheKey)) {
    return { translated: cache.get(cacheKey), provider: "Cache", latencyMs: 1 };
  }

  for (const p of [
    { name: "Microsoft Translator", fn: translateWithMicrosoft },
    { name: "SimplyTranslate", fn: translateWithSimply }
  ]) {
    try {
      const translated = await p.fn(clean, sourceLang, targetLang);
      if (translated) {
        cache.set(cacheKey, translated);
        return { translated, provider: p.name, latencyMs: Date.now() - start };
      }
    } catch (e) {
      console.error(`${p.name} error:`, e.message);
    }
  }

  return { translated: clean, provider: "direct", latencyMs: Date.now() - start };
}

module.exports = { translateText };
