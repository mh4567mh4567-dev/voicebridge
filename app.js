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
  const exportChatBtn = $("exportChatBtn") || $("exportBtn");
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

  function joinCurrentRoom() {
    const cleanName = (userNameEl?.value || "").trim().slice(0, 40);
    if (!cleanName) {
      userNameEl?.focus();
      return;
    }
    const cleanRoom = (roomIdEl?.value || "").trim().slice(0, 64) || genRoomCode();
    const myLang = myLangEl?.value || "ar";
    const peerLang = peerLangEl?.value || "en";

    if (roomIdEl) roomIdEl.value = cleanRoom;
    if (roomTitle) roomTitle.textContent = `الغرفة: ${cleanRoom}`;
    if (pairLabel) pairLabel.textContent = `${cleanName} (${myLang} ↔ ${peerLang})`;

    messagesEl.innerHTML = "";
    chatLog.length = 0;

    socket.emit("join_room", {
      roomId: cleanRoom,
      myLang,
      peerLang,
      username: cleanName
    });
  }

  joinBtn?.addEventListener("click", joinCurrentRoom);

  inviteBtn?.addEventListener("click", async () => {
    const r = (roomIdEl?.value || "").trim();
    if (!r) return;
    const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(r)}`;
    try {
      await navigator.clipboard.writeText(url);
      inviteBtn.textContent = "تم نسخ الرابط";
      setTimeout(() => (inviteBtn.textContent = "نسخ رابط الدعوة"), 1500);
    } catch {
      prompt("انسخ رابط الدعوة:", url);
    }
  });

  exportChatBtn?.addEventListener("click", () => {
    const lines = chatLog.map((m) =>
      `[${new Date(m.timestamp || Date.now()).toLocaleString()}] ${m.senderName}: ${m.originalText} => ${m.translatedText}`
    );
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `voicebridge-${roomIdEl?.value || "chat"}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  deleteChatBtn?.addEventListener("click", () => {
    const ok = confirm("هل أنت متأكد من حذف المحادثة من الجانبين؟ لا يمكن التراجع.");
    if (!ok) return;
    socket.emit("clear_chat");
  });

  socket.on("chat_cleared", () => {
    messagesEl.innerHTML = "";
    chatLog.length = 0;
  });

  function sendMessage() {
    const text = (messageInput?.value || "").trim();
    if (!text) return;
    if (!(roomIdEl?.value || "").trim()) {
      joinCurrentRoom();
    }
    socket.emit("send_message", {
      text,
      sourceLang: myLangEl?.value || "ar",
      targetLang: peerLangEl?.value || "en",
      tempId: Date.now()
    });
    messageInput.value = "";
    messageInput.style.height = "auto";
  }

  sendBtn?.addEventListener("click", sendMessage);
  messageInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  messageInput?.addEventListener("input", () => {
    socket.emit("typing", { isTyping: true });
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => socket.emit("typing", { isTyping: false }), 900);
  });

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  voiceBtn?.addEventListener("click", () => {
    if (!SpeechRec) {
      alert("المتصفح لا يدعم التعرف الصوتي المباشر.");
      return;
    }
    if (listening) {
      recognition?.stop();
      listening = false;
      voiceBtn.textContent = "بدء الميكروفون المترجم";
      return;
    }
    recognition = new SpeechRec();
    recognition.lang = (myLangEl?.value || "ar") === "ar" ? (dialectEl?.value || "ar-SA") : myLangEl.value;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (!transcript) return;
      socket.emit("voice_transcript", {
        text: transcript,
        sourceLang: myLangEl?.value || "ar",
        targetLang: peerLangEl?.value || "en",
        tempId: Date.now()
      });
    };
    recognition.onend = () => {
      listening = false;
      voiceBtn.textContent = "بدء الميكروفون المترجم";
    };
    recognition.start();
    listening = true;
    voiceBtn.textContent = "إيقاف الميكروفون";
  });

  socket.on("connect", () => {
    if (connStatus) connStatus.textContent = "متصل";
  });
  socket.on("disconnect", () => {
    if (connStatus) connStatus.textContent = "غير متصل";
  });

  socket.on("chat_history", (list) => {
    messagesEl.innerHTML = "";
    chatLog.length = 0;
    if (Array.isArray(list)) {
      list.forEach((m) => appendMessage(m, { speak: false }));
    }
  });

  socket.on("receive_message", (msg) => appendMessage(msg, { speak: true }));
  socket.on("receive_voice_translation", (msg) => appendMessage(msg, { speak: true }));

  socket.on("system_notice", (data) => {
    if (!data?.text) return;
    const div = document.createElement("div");
    div.className = "notice";
    div.textContent = data.text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });

  socket.on("typing", (data) => {
    if (!typingEl) return;
    typingEl.textContent = data?.name ? `${data.name} يكتب الآن...` : "";
  });

  setTimeout(() => userNameEl?.focus(), 50);
})();
