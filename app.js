(() => {
  const socket = io({
    auth: {
      userId: sessionStorage.getItem("vb_uid") || (() => {
        const id = "u_" + Math.random().toString(36).slice(2, 12);
        sessionStorage.setItem("vb_uid", id);
        return id;
      })()
    }
  });
  window.vbSocket = socket;

  const $ = (id) => document.getElementById(id);

  const userNameEl = $("userName");
  const roomIdEl = $("roomId");
  const myLangEl = $("myLang");
  const peerLangEl = $("peerLang");
  const dialectEl = $("dialect");
  const viewEl = $("view");
  const themeEl = $("theme");
  const fontEl = $("font");
  const genderEl = $("gender");
  const rateEl = $("rate");
  const pitchEl = $("pitch");
  const volumeEl = $("volume");
  const autoSpeakEl = $("autoSpeak");
  const joinBtn = $("joinBtn");
  const inviteBtn = $("inviteBtn");
  const exportChatBtn = $("exportChatBtn") \vert{}\vert{} $("exportBtn");
  const deleteChatBtn = $("deleteChatBtn");
  const connStatus = $("connStatus");
  const lastLatency = $("lastLatency");
  const activeProvider = $("activeProvider");
  const roomTitle = $("roomTitle");
  const pairLabel = $("pairLabel");
  const messagesEl = $("messages");
  const typingEl = $("typing");
  const messageInput = $("messageInput");
  const sendBtn = $("sendBtn");
  const voiceBtn = $("voiceBtn");

  const langCatalog = (window.VB_LANGUAGES && window.VB_LANGUAGES.LANGUAGES) || [
    { code: "ar", label: "العربية" },
    { code: "en", label: "English" },
    { code: "de", label: "Deutsch" },
    { code: "fr", label: "Français" },
    { code: "es", label: "Español" },
    { code: "tr", label: "Türkçe" },
    { code: "ko", label: "한국어" },
    { code: "zh", label: "中文" }
  ];

  const dialects = [
    { code: "ar-SA", label: "خليجي / عام" },
    { code: "ar-EG", label: "مصري" },
    { code: "ar-LB", label: "شامي" },
    { code: "ar-MA", label: "مغاربي" }
  ];

  const chatLog = [];
  let typingTimer = null;
  let recognition = null;
  let listening = false;

  function fillSelect(select, items, defaultCode) {
    if (!select) return;
    select.innerHTML = "";
    for (const item of items) {
      const opt = document.createElement("option");
      opt.value = item.code;
      opt.textContent = item.label;
      if (item.code === defaultCode) opt.selected = true;
      select.appendChild(opt);
    }
  }

  fillSelect(myLangEl, langCatalog, "ar");
  fillSelect(peerLangEl, langCatalog, "en");
  fillSelect(dialectEl, dialects, "ar-SA");

  if (userNameEl && userNameEl.value === "أحمد") userNameEl.value = "";
  if (roomIdEl && roomIdEl.value === "room-101") roomIdEl.value = "";

  const urlParams = new URLSearchParams(location.search);
  const urlRoom = (urlParams.get("room") || "").trim().slice(0, 64);
  if (urlRoom && roomIdEl) roomIdEl.value = urlRoom;

  function genRoomCode() {
    return "room-" + Math.random().toString(36).slice(2, 8);
  }

  function applyPreferences() {
    document.body.dataset.theme = themeEl?.value || "";
    document.documentElement.style.fontSize = fontEl?.value || "15px";
    messagesEl.classList.remove("only-tr", "only-src");
    if (viewEl?.value) messagesEl.classList.add(viewEl.value);
  }

  [viewEl, themeEl, fontEl].forEach((el) => el?.addEventListener("change", applyPreferences));
  applyPreferences();

  function speakText(text, langCode) {
    if (!autoSpeakEl?.checked || !text || !("speechSynthesis" in window)) return;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langCode === "ar" ? (dialectEl?.value || "ar-SA") : langCode;
      utter.rate = Number(rateEl?.value || 1);
      utter.pitch = Number(pitchEl?.value || 1);
      utter.volume = Number(volumeEl?.value || 1);
      const voices = speechSynthesis.getVoices();
      const g = (genderEl?.value || "").toLowerCase();
      if (g && voices.length) {
        const match = voices.find((v) =>
          v.lang.toLowerCase().startsWith(langCode) &&
          v.name.toLowerCase().includes(g === "female" ? "female" : "male")
        );
        if (match) utter.voice = match;
      }
      speechSynthesis.cancel();
      speechSynthesis.speak(utter);
    } catch {}
  }

  function appendMessage(msg, { speak = false } = {}) {
    if (!msg || !messagesEl) return;
    chatLog.push(msg);

    const card = document.createElement("article");
    card.className = "msg " + (msg.isMine ? "mine" : "peer");
    card.dataset.id = msg.id || "";

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `${msg.senderName || "مستخدم"} • ${msg.sourceLang} → ${msg.targetLang}`;

    const orig = document.createElement("div");
    orig.className = "orig";
    orig.textContent = msg.originalText || "";

    const tr = document.createElement("div");
    tr.className = "tr";
    tr.textContent = msg.translatedText || "";

    card.append(meta, orig, tr);
    messagesEl.appendChild(card);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    if (typeof msg.latencyMs === "number" && lastLatency) {
      lastLatency.textContent = `${msg.latencyMs} ms`;
    }
    if (msg.provider && activeProvider) {
      activeProvider.textContent = msg.provider;
    }
    if (speak && !msg.isMine && msg.translatedText) {
      speakText(msg.translatedText, msg.targetLang || myLangEl.value);
    }
  }

  function
