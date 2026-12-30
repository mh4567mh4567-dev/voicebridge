const $ = (id) => document.getElementById(id);
const langNames = Object.fromEntries(LANGUAGES.map((l) => [l.code, l.nameAr]));
const locales = Object.fromEntries(LANGUAGES.map((l) => [l.code, l.speechLocale]));
for (const [id, def] of [["myLang", "ar"], ["peerLang", "en"]]) {
  for (const l of LANGUAGES) $(id).add(new Option(`${l.flag} ${l.nativeName}`, l.code));
  $(id).value = def;
}
for (const [v, name] of Object.entries(DIALECTS)) $("dialect").add(new Option(name, v));
const localeOf = (lang) => (lang === "ar" ? $("dialect").value : locales[lang]);

let userId = localStorage.getItem("vbUserId");
if (!userId) {
  userId = Date.now().toString(36) + Math.random().toString(36).slice(2);
  localStorage.setItem("vbUserId", userId);
}
const socket = io({ auth: { userId } });

let recognition = null;
let wantMic = false;  // هل يريد المستخدم بقاء الميكروفون يعمل
let lastSaid = "", lastAt = 0;
let speaking = 0;     // عدد المقاطع التي تُنطق الآن

const room = () => $("roomId").value.trim() || "room-101";

function join() {
  const myLang = $("myLang").value;
  $("roomTitle").textContent = `غرفة: ${room()}`;
  $("pairLabel").textContent = `${langNames[myLang]} ⇄ ${langNames[$("peerLang").value]}`;
  socket.emit("join_room", { roomId: room(), userName: $("userName").value.trim() || "مستخدم", myLang });
}

// textContent فقط: لا يُنفَّذ أي كود يرسله المستخدمون
function add(tag, className, text, parent) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  el.dir = "auto";
  parent.appendChild(el);
  return el;
}

function scrollDown() { $("messages").scrollTop = $("messages").scrollHeight; }

function render(m) {
  const card = add("div", m.isMine ? "msg mine" : "msg", "", $("messages"));
  add("small", "", `${m.senderName} • ${langNames[m.sourceLang]}`, card);
  const src = add("div", "src", "", card);
  for (const part of m.originalText.split(/(\s+)/)) {
    const w = add("span", "", part, src);
    if (m.sourceLang === "en" && /[a-z]/i.test(part)) w.onclick = () => define(part.replace(/[^a-z'-]/gi, ""));
  }
  if (m.translatedText) add("div", "tr", m.translatedText, card);
  if (m.hints?.length) add("small", "", `📖 ${m.hints.join(" • ")}`, card);
  add("small", "", typeof m.timestamp === "string" ? m.timestamp : new Date(m.timestamp || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), card);
  if (m.translatedText) add("button", "replay", "🔊 استمع", card).onclick = () => speak(m.translatedText, m.targetLang, true);
  scrollDown();
}

function showMetrics(m) {
  $("lastLatency").textContent = `${m.latencyMs} ms`;
  if (m.provider) $("activeProvider").textContent = m.provider;
}

function caption(text) {
  $("caption").hidden = false;
  $("caption").textContent = text;
}

// يفضّل الأصوات الأقرب للبشري المطابقة للغة
function bestVoice(locale) {
  const score = (v) => (v.lang === locale ? 2 : 0) + (/natural|neural|premium/i.test(v.name) ? 4 : /google|microsoft/i.test(v.name) ? 1 : 0);
  const gender = $("gender").value;
  // المتصفح لا يصرّح بجنس الصوت، فنستدل من اسمه
  const names = { female: /female|zira|samantha|anna|katja|salma|zariyah|hoda/i, male: /\bmale|david|mark|daniel|stefan|conrad|hamed|shakir|naayf/i }[gender];
  return speechSynthesis.getVoices().filter((v) => v.lang.slice(0, 2) === locale.slice(0, 2))
    .sort((a, b) => score(b) + (names?.test(b.name) ? 10 : 0) - score(a) - (names?.test(a.name) ? 10 : 0))[0];
}

// speechSynthesis يصفّ المقاطع بنفسه؛ ونوقف الميكروفون أثناء النطق
function speak(text, lang, force) {
  if ((!force && !$("autoSpeak").checked) || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(String(text || "").replace(/https?:\/\/\S+|\p{Extended_Pictographic}/gu, "").trim());
  if (!u.text) return;
  u.lang = localeOf(lang);
  u.voice = bestVoice(u.lang) || null;
  for (const k of ["rate", "pitch", "volume"]) u[k] = Number($(k).value);
  speaking++;
  $("remoteVideo").volume = 0.2; // خفض صوت الطرف الآخر أثناء نطق الترجمة
  recognition?.abort();
  u.onend = u.onerror = () => { speaking = Math.max(0, speaking - 1); if (!speaking) $("remoteVideo").volume = 1; listen(); };
  speechSynthesis.speak(u);
}

function listen() {
  if (!wantMic || speaking || recognition) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SR();
  recognition.lang = localeOf($("myLang").value);
  recognition.continuous = true;
  recognition.onresult = (e) => {
    const text = e.results[e.results.length - 1][0].transcript.trim();
    if (!text || (text === lastSaid && Date.now() - lastAt < 4000)) return;
    lastSaid = text; lastAt = Date.now();
    socket.emit("voice_transcript", { roomId: room(), text, sourceLang: $("myLang").value, targetLang: $("peerLang").value });
    render({ isMine: true, senderName: $("userName").value, sourceLang: $("myLang").value, originalText: text });
  };
  recognition.onerror = (e) => {
    if (["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"].includes(e.error)) {
      setMic(false);
      caption(`تعذر تشغيل الميكروفون: ${e.error}`);
    }
  };
  // المتصفح يوقف الاستماع عند الصمت، فنعيد تشغيله
  recognition.onend = () => { recognition = null; setTimeout(listen, 300); };
  recognition.start();
}

function setMic(on) {
  wantMic = on;
  $("voiceBtn").classList.toggle("active", on);
  $("voiceBtn").textContent = on ? "إيقاف الميكروفون المترجم" : "بدء الميكروفون المترجم";
  if (on) { caption("جاري الاستماع..."); listen(); }
  else recognition?.abort();
}

function send() {
  const text = $("messageInput").value.trim();
  if (!text || !socket.connected) return;
  socket.emit("send_message", { roomId: room(), text, sourceLang: $("myLang").value, targetLang: $("peerLang").value, tempId: Date.now() });
  $("messageInput").value = "";
}

socket.on("connect", () => { $("connStatus").textContent = "متصل"; join(); });
socket.on("disconnect", () => { $("connStatus").textContent = "منقطع"; });
socket.on("chat_history", (list) => { $("messages").replaceChildren(); list.forEach(render); });
socket.on("system_notice", ({ text }) => { add("div", "notice", text, $("messages")); scrollDown(); });
socket.on("receive_message", (m) => {
  render(m);
  showMetrics(m);
  if (!m.isMine) speak(m.translatedText, m.targetLang);
});
socket.on("receive_voice_translation", (m) => {
  render(m);
  showMetrics(m);
  caption(`${m.senderName}: ${m.translatedText}`);
  speak(m.translatedText, m.targetLang);
});

$("joinBtn").onclick = join;
$("sendBtn").onclick = send;
$("voiceBtn").onclick = () => {
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) return caption("متصفحك لا يدعم التعرف على الصوت. جرّب Chrome أو Edge.");
  setMic(!wantMic);
};
$("messageInput").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
};
$("myLang").onchange = () => { join(); recognition?.abort(); };
$("peerLang").onchange = join;

// رابط الدعوة، تنزيل المحادثة، مؤشر الكتابة
const invited = new URLSearchParams(location.search).get("room");
if (invited) $("roomId").value = invited;
$("inviteBtn").onclick = async () => {
  const link = `${location.origin}${location.pathname}?room=${encodeURIComponent(room())}`;
  try { await navigator.clipboard.writeText(link); caption("تم نسخ رابط الدعوة"); }
  catch { caption(link); }
};
$("exportBtn").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([$("messages").innerText], { type: "text/plain" }));
  a.download = `${room()}.txt`;
  a.click();
};
let typingTimer, lastTyping = 0;
$("messageInput").oninput = () => {
  if (Date.now() - lastTyping > 1000) { lastTyping = Date.now(); socket.emit("typing"); }
};
socket.on("typing", ({ name }) => {
  $("typing").textContent = `${name} يكتب...`;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => ($("typing").textContent = ""), 2000);
});

async function define(word) {
  try {
    const r = await fetch(`/api/dictionary?lang=en&word=${encodeURIComponent(word)}`);
    const d = await r.json();
    caption(r.ok ? `${d.word}: ${d.definition} ${d.example} ${d.synonyms.slice(0, 4).join(", ")}` : "لا يوجد شرح لهذه الكلمة");
  } catch { caption("تعذر الوصول إلى القاموس"); }
}

// الإعدادات: المظهر عام، واللغة لكل غرفة
const general = ["gender", "view", "theme", "font", "rate", "pitch", "volume"];
const perRoom = ["myLang", "peerLang", "dialect"];
const load = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
function apply(values) { for (const [id, v] of Object.entries(values)) $(id).value = v; }
function look() {
  $("dialect").parentElement.hidden = $("myLang").value !== "ar";
  document.body.dataset.theme = $("theme").value;
  $("messages").className = $("view").value;
  $("messages").style.fontSize = $("font").value;
}
function save(key, ids) { localStorage.setItem(key, JSON.stringify(Object.fromEntries(ids.map((id) => [id, $(id).value])))); }

apply(load("vb:general"));
apply(load(`vb:room:${room()}`));
const suggested = new URLSearchParams(location.search).get("lang");
if (langNames[suggested]) $("myLang").value = suggested;
look();
for (const id of general) $(id).addEventListener("change", () => { save("vb:general", general); look(); });
for (const id of perRoom) $(id).addEventListener("change", () => { save(`vb:room:${room()}`, perRoom); look(); });
$("roomId").addEventListener("change", () => { apply(load(`vb:room:${room()}`)); join(); });

$("inviteBtn").onclick = async () => {
  // غرفة جديدة برمز صعب التخمين إن كانت الغرفة الافتراضية
  if (room() === "room-101") {
    $("roomId").value = (await (await fetch("/api/rooms", { method: "POST" })).json()).roomId;
    join();
  }
  const link = `${location.origin}/?room=${encodeURIComponent(room())}&lang=${$("peerLang").value}`;
  try { await navigator.clipboard.writeText(link); caption("تم نسخ رابط الدعوة ✓"); }
  catch { caption(link); }
};
// مسح المحادثة من الجانبين
$("deleteChatBtn")?.addEventListener("click", () => {
  const ok = confirm("هل أنت متأكد من حذف المحادثة من الجانبين؟ لا يمكن التراجع.");
  if (!ok) return;
  socket.emit("clear_chat", { roomId: room() });
});

function onChatCleared() {
  $("messages").replaceChildren();
}

socket.on("chat_cleared", onChatCleared);
socket.on("room_cleared", onChatCleared);
