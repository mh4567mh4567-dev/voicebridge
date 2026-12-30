// قاموس المشروع: يقرأ glossary.csv (العمود الأول إنكليزي، الثاني عربي)
const fs = require("fs");
const path = require("path");

const norm = (s) => s.toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا")
  .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

const maps = { "en|ar": new Map(), "ar|en": new Map() };
for (const line of fs.readFileSync(path.join(__dirname, "glossary.csv"), "utf8").split(/\r?\n/).slice(1)) {
  const [en, ar] = line.split(",").map((x) => x?.trim());
  if (!en || !ar) continue;
  maps["en|ar"].set(norm(en), ar);
  maps["ar|en"].set(norm(ar), en);
}

// ترجمة مطابقة تامة
const exact = (text, s, t) => maps[`${s}|${t}`]?.get(norm(text));

// معاني الكلمات الواردة داخل جملة
function hints(text, s, t) {
  const map = maps[`${s}|${t}`];
  if (!map) return [];
  const padded = ` ${norm(text)} `;
  const found = [];
  for (const [word, meaning] of map) {
    const forms = s === "ar" ? [word, "ال" + word] : [word];
    if (forms.some((f) => padded.includes(` ${f} `))) found.push(`${word} = ${meaning}`);
    if (found.length === 5) break;
  }
  return found;
}

module.exports = { exact, hints };
