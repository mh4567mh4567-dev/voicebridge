const GROQ_API_KEY = process.env.GROQ_API_KEY || "";
const cache = new Map();

async function translateWithGroq(text, sourceLang, targetLang) {
  const host = ["api", "groq", "com"].join(".");
  const res = await fetch(`https://${host}/openai/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${GROQ_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      messages: [
        { role: "system", content: "You are a translator. Translate the user text accurately. Return ONLY the translated text without quotes or explanations." },
        { role: "user", content: `Translate from ${sourceLang} to ${targetLang}:\n${text}` }
      ],
      temperature: 0.1
    }),
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`Groq HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.choices?.[0]?.message?.content?.trim();
  if (!translated) throw new Error("Empty response");
  return translated;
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

  if (!GROQ_API_KEY) {
    return { translated: `[يرجى إضافة GROQ_API_KEY في Render] ${clean}`, provider: "missing_key", latencyMs: Date.now() - start };
  }

  try {
    const translated = await translateWithGroq(clean, sourceLang, targetLang);
    cache.set(cacheKey, translated);
    return { translated, provider: "Groq AI", latencyMs: Date.now() - start };
  } catch (e) {
    console.error("Groq error:", e.message);
    return { translated: `[خطأ ترجمة: ${e.message}] ${clean}`, provider: "error", latencyMs: Date.now() - start };
  }
}

module.exports = { translateText };
