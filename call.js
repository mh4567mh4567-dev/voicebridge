// مكالمة 1:1. الوسائط مشفرة بـ DTLS-SRTP، والإشارة تمر عبر Socket.io
let pc = null, local = null, peer = null, ringTimer = null, pending = [];

function ui(state) { // idle | calling | ringing | active
  $("callBtn").hidden = $("videoBtn").hidden = state !== "idle";
  $("acceptBtn").hidden = state !== "ringing";
  $("hangBtn").hidden = state === "idle";
  $("videos").hidden = state !== "active";
}

function reset(message) {
  clearTimeout(ringTimer);
  pc?.close();
  local?.getTracks().forEach((t) => t.stop());
  pc = local = peer = null;
  pending = [];
  $("remoteVideo").srcObject = $("localVideo").srcObject = null;
  ui("idle");
  if (message) caption(message);
}

function hangup() {
  if (peer) socket.emit("call:hangup", { to: peer.id });
  else socket.emit("call:cancel");
  reset("انتهت المكالمة");
}

async function media(video) {
  local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video });
  $("localVideo").srcObject = local;
}

async function connect() {
  const { iceServers } = await (await fetch("/api/ice")).json();
  pc = new RTCPeerConnection({ iceServers });
  local.getTracks().forEach((t) => pc.addTrack(t, local));
  pc.onicecandidate = (e) => e.candidate && socket.emit("webrtc:ice", { to: peer.id, data: e.candidate });
  pc.ontrack = (e) => { $("remoteVideo").srcObject = e.streams[0]; };
  pc.onconnectionstatechange = () => { if (pc?.connectionState === "failed") { hangup(); caption("فشل الاتصال، قد تحتاج خادم TURN"); } };
  ui("active");
}

async function start(video) {
  if (pc || local) return;
  try { await media(video); } catch { return reset("تعذر الوصول إلى الميكروفون أو الكاميرا"); }
  ui("calling");
  caption("جاري الاتصال...");
  socket.emit("call:invite", { video });
  ringTimer = setTimeout(() => { hangup(); caption("لا يوجد رد"); }, 40000);
}

socket.on("call:invite", ({ from, name, video }) => {
  if (peer || local) return socket.emit("call:hangup", { to: from, reason: "busy" });
  peer = { id: from, video };
  ui("ringing");
  caption(`${name} يتصل بك (${video ? "فيديو" : "صوت"})`);
});

$("acceptBtn").onclick = async () => {
  const video = peer?.video;
  $("acceptBtn").hidden = true;
  try {
    await media(video);
    if (!peer) return reset("انتهت المكالمة");
    await connect();
    socket.emit("call:accept", { to: peer.id });
  } catch { hangup(); caption("تعذر بدء المكالمة"); }
};

socket.on("call:accept", async ({ from }) => {
  if (!local || peer) return socket.emit("call:hangup", { to: from });
  clearTimeout(ringTimer);
  peer = { id: from };
  socket.emit("call:cancel", { except: from });
  await connect();
  await pc.setLocalDescription(await pc.createOffer());
  socket.emit("webrtc:offer", { to: from, data: pc.localDescription });
});

async function remote(description) {
  await pc.setRemoteDescription(description);
  for (const c of pending.splice(0)) await pc.addIceCandidate(c);
}
socket.on("webrtc:offer", async ({ from, data }) => {
  if (!pc || from !== peer.id) return;
  await remote(data);
  await pc.setLocalDescription(await pc.createAnswer());
  socket.emit("webrtc:answer", { to: from, data: pc.localDescription });
});
socket.on("webrtc:answer", ({ from, data }) => { if (pc && from === peer.id) remote(data); });
socket.on("webrtc:ice", ({ from, data }) => {
  if (from !== peer?.id) return;
  if (pc?.remoteDescription) pc.addIceCandidate(data); else pending.push(data);
});
socket.on("call:hangup", ({ from, reason }) => {
  if (from === peer?.id) reset(reason === "busy" ? "الطرف الآخر مشغول" : "انتهت المكالمة");
  else if (!peer && local) reset(reason === "busy" ? "الطرف الآخر مشغول" : "رُفضت المكالمة");
});
socket.on("disconnect", () => reset());

$("callBtn").onclick = () => start(false);
$("videoBtn").onclick = () => start(true);
$("hangBtn").onclick = hangup;
ui("idle");
