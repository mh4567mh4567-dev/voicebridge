// المحولات الثلاثة. لاستبدال أي طبقة لاحقاً غيّر المحول فقط.
const { randomUUID } = require("crypto");
const { translateText } = require("./translationEngine");

const fs = require("fs");
const DATA = process.env.DATA_FILE || "data.json";

const glossary = require("./glossary");
const LANGS = require("./languages").LANGUAGES.map((l) => l.code);

// TranslationEngine: أي مزود جديد يطبق translate()
const translationEngine = { translate: translateText };

// MessagingGateway: التخزين في الذاكرة + Socket.io (لاحقاً PostgreSQL / واتساب)
function createMessagingGateway(io, engine = translationEngine) {
  let saved = [];
  try { saved = JSON.parse(fs.readFileSync(DATA, "utf8")); } catch {}
  const rooms = new Map(saved);   // roomId -> messages
  const queues = new Map();  // يحافظ على ترتيب الرسائل داخل الغرفة

  const history = (roomId) => rooms.get(roomId) || [];
  const members = async (roomId) => io.in(roomId).fetchSockets();

  // نسخة خاصة لكل مستلم: مترجمة إلى لغته هو تلقائياً
  async function viewFor(m, peer) {
    const mine = peer.data.userId === m.senderId;
    const otherPeer = (await members(m.roomId)).find((s) => s.data.userId !== m.senderId);
    const lang = mine ? (otherPeer?.data.myLang || m.targetLang || peer.data.myLang) : peer.data.myLang;
    const t = await engine.translate(m.originalText, m.sourceLang, lang);
    return { ...m, isMine: mine, hints: glossary.hints(m.originalText, m.sourceLang, lang), targetLang: lang, translatedText: t.translated,
             provider: t.provider, latencyMs: t.latencyMs };
  }

  function publish(roomId, message, event, includeSender) {
    const job = (queues.get(roomId) || Promise.resolve()).then(async () => {
      rooms.set(roomId, [...history(roomId), message].slice(-200));
      fs.writeFileSync(DATA, JSON.stringify([...rooms]));
      const peers = await members(roomId);
      await Promise.all(peers
        .filter((p) => includeSender || p.data.userId !== message.senderId)
        .map(async (p) => p.emit(event, await viewFor(message, p))));
    }).catch((e) => console.error("publish:", e.message));
    queues.set(roomId, job);
    return job;
  }

  async function sendHistory(socket, roomId) {
    socket.emit("chat_history",
      await Promise.all(history(roomId).map((m) => viewFor(m, socket))));
  }

  async function clearRoom(roomId) {
    rooms.delete(roomId);
    fs.writeFileSync(DATA, JSON.stringify([...rooms]));
    io.to(roomId).emit("chat_cleared", { roomId });
  }

  return { publish, sendHistory, clearRoom };
}

// يتحقق من المدخلات ويبني الرسالة. الاسم والغرفة من الخادم لا من الحمولة
function buildMessage(socket, p) {
  const text = typeof p?.text === "string" ? p.text.trim().slice(0, 500) : "";
  const { roomId, userId, userName } = socket.data;
  if (!roomId || !text || !LANGS.includes(p.sourceLang) || !LANGS.includes(p.targetLang)) return null;
  return {
    id: randomUUID(),
    tempId: p.tempId,
    roomId,
    senderId: userId,
    senderName: userName,
    originalText: text,
    sourceLang: p.sourceLang,
    targetLang: p.targetLang,
    status: "sent",
    timestamp: Date.now()
  };
}

// VoicePipeline: يستقبل نص STT الآن، ولاحقاً صوت WebRTC/SFU
function createVoicePipeline(gateway) {
  return {
    handleTranscript(socket, payload) {
      const m = buildMessage(socket, payload);
      if (m) return gateway.publish(m.roomId, m, "receive_voice_translation", false);
    }
  };
}

module.exports = { LANGS, translationEngine, createMessagingGateway, createVoicePipeline, buildMessage };
