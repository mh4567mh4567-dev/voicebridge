const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const a = require("./adapters");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 5e4 });
const gateway = a.createMessagingGateway(io);
const voice = a.createVoicePipeline(gateway);

app.use(express.json({ limit: "10kb" }));
app.use(express.static(__dirname));
app.get("/languages.js", (req, res) => res.sendFile(path.join(__dirname, "languages.js")));

// TURN اختياري عبر متغيرات البيئة
app.get("/api/ice", (req, res) => {
  const iceServers = [{ urls: "stun:https://google.com" }];
  if (process.env.TURN_URL) iceServers.push({ urls: process.env.TURN_URL, username: process.env.TURN_USER, credential: process.env.TURN_PASS });
  res.json({ iceServers });
});

app.post("/api/rooms", (req, res) => {
  const roomId = "VB-" + require("crypto").randomBytes(5).toString("hex").toUpperCase();
  res.json({ roomId, invitePath: `/?room=${roomId}` });
});

// معاني الكلمات: المصدر الخارجي يغطي الإنجليزية فقط
app.get("/api/dictionary", async (req, res) => {
  const word = String(req.query.word || "").slice(0, 40);
  if (!word || req.query.lang !== "en") return res.status(404).json({ error: "unsupported" });
  try {
    const r = await fetch(`https://dictionaryapi.dev{encodeURIComponent(word)}`, { signal: AbortSignal.timeout(5000) });
    const d = (await r.json())[0]?.meanings?.[0]?.definitions?.[0];
    if (!d) return res.status(404).json({ error: "not_found" });
    res.json({ word, definition: d.definition, example: d.example || "", synonyms: d.synonyms || [] });
  } catch { res.status(502).json({ error: "unavailable" }); }
});

app.post("/api/translate", async (req, res) => {
  const { text, sourceLang, targetLang } = req.body || {};
  if (typeof text !== "string" || text.length > 500 ||
      !a.LANGS.includes(sourceLang) || !a.LANGS.includes(targetLang)) {
    return res.status(400).json({ error: "bad_request" });
  }
  res.json(await a.translationEngine.translate(text, sourceLang, targetLang));
});

io.on("connection", (socket) => {
  socket.data.userId = String(socket.handshake.auth?.userId || socket.id);

  socket.on("clear_chat", async (p) => {
    const roomId = socket.data.roomId || String(p?.roomId || "").slice(0, 64);
    if (!roomId) return;
    await gateway.clearRoom(roomId);
  });

  socket.on("join_room", async (p) => {
    const roomId = String(p?.roomId || "").slice(0, 64);
    if (!roomId || !a.LANGS.includes(p.myLang)) return;
    const old = socket.data.roomId;
    if (old && old !== roomId) socket.leave(old);
    Object.assign(socket.data, { roomId, myLang: p.myLang,
      userName: String(p.userName || "مستخدم").slice(0, 40) });
    socket.join(roomId);

    // إرسال بيانات الأعضاء ولغاتهم للطرفين لربطهما تلقائياً
    const sockets = await io.in(roomId).fetchSockets();
    const peersInfo = sockets.map((s) => ({ userId: s.data.userId, name: s.data.userName, lang: s.data.myLang }));
    io.to(roomId).emit("room_peers", peersInfo);

    await gateway.sendHistory(socket, roomId);
    if (old !== roomId) socket.to(roomId).emit("system_notice",
      { text: `انضم ${socket.data.userName} إلى المحادثة` });
  });

  socket.on("send_message", (p) => {
    const m = a.buildMessage(socket, p);
    if (m) gateway.publish(m.roomId, m, "receive_message", true);
  });

  // إشارة المكالمة: التمرير مسموح داخل الغرفة نفسها فقط
  const inRoom = (id) => io.sockets.adapter.rooms.get(socket.data.roomId)?.has(id);
  socket.on("call:invite", (p) => {
    const { roomId, userName } = socket.data;
    if (roomId) socket.to(roomId).emit("call:invite", { from: socket.id, name: userName, video: !!p?.video });
  });
  socket.on("call:cancel", (p) => {
    const { roomId } = socket.data;
    if (roomId) socket.to(roomId).except(String(p?.except || "")).emit("call:hangup", { from: socket.id });
  });
  for (const event of ["call:accept", "call:hangup", "webrtc:offer", "webrtc:answer", "webrtc:ice"]) {
    socket.on(event, (p) => {
      if (inRoom(p?.to)) io.to(p.to).emit(event, { from: socket.id, data: p.data, reason: p.reason });
    });
  }
  socket.on("disconnecting", async () => {
    const { roomId } = socket.data;
    if (roomId) {
      socket.to(roomId).emit("call:hangup", { from: socket.id });
      const sockets = (await io.in(roomId).fetchSockets()).filter((s) => s.id !== socket.id);
      const peersInfo = sockets.map((s) => ({ userId: s.data.userId, name: s.data.userName, lang: s.data.myLang }));
      socket.to(roomId).emit("room_peers", peersInfo);
    }
  });

  socket.on("typing", () => {
    const { roomId, userName } = socket.data;
    if (roomId) socket.to(roomId).emit("typing", { name: userName });
  });

  socket.on("voice_transcript", (p) => voice.handleTranscript(socket, p));

  socket.on("disconnect", () => {
    const { roomId, userName } = socket.data;
    if (roomId) socket.to(roomId).emit("system_notice", { text: `غادر ${userName} المحادثة` });
  });
});

app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`VoiceBridge يعمل على المنفذ ${PORT}`));
