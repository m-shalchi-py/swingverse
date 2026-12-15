"use strict";
/*
  Game portal server (zero dependencies, Node 18+).
  1) Serves the static site from ./public (with gzip + caching).
  2) /relay : a small WebSocket relay so online multiplayer works through the
     server (no WebRTC / STUN / TURN / external services needed).
  Environment variables:
    PORT            listening port (default 3000)
    ADMIN_PASSWORD  if set, /admin/ asks for a password (user: admin)
    MAX_PEERS       max simultaneous relay connections (default 2000)
*/
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");

const BUILD = "origami-integration-v3"; // shown at /healthz so you can confirm which version is live
const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.join(__dirname, "public");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Barkhat@P@ssw0rd"; // Test default; override before public deployment.

/* ------------------------------------------------------------------ */
/* Static files                                                        */
/* ------------------------------------------------------------------ */
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
  ".mp4": "video/mp4", ".webm": "video/webm", ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml", ".wasm": "application/wasm",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".map": "application/json",
};
const COMPRESSIBLE = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".txt", ".xml", ".map", ".gltf"]);
const gzCache = new Map(); // file+mtime -> gzipped Buffer

function cacheControl(rel, ext) {
  if (rel === "/games/origami-ops/sw.js" || rel === "/games/origami-ops/offline-manifest.json" || rel === "/games/origami-ops/Origami-Offline.html") return "no-cache";
  if (rel === "/" || rel.endsWith("/index.html") || rel === "/games.js" || rel === "/site.config.js") return "no-cache"; // list of games updates instantly
  if (rel.startsWith("/fonts/")) return "public, max-age=31536000, immutable";
  if (rel.startsWith("/covers/")) return "public, max-age=604800";
  if (rel.startsWith("/games/")) return "public, max-age=3600";
  if (ext === ".css" || ext === ".js") return "public, max-age=600";
  return "public, max-age=3600";
}

function sendNotFound(req, res) {
  fs.readFile(path.join(ROOT, "404.html"), (err, body) => {
    res.writeHead(404, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" });
    res.end(req.method === "HEAD" ? undefined : err ? "404" : body);
  });
}

function sendFile(req, res, file, st, rel) {
  const ext = path.extname(file).toLowerCase();
  const etag = 'W/"' + st.size.toString(16) + "-" + Math.floor(st.mtimeMs).toString(16) + '"';
  const headers = {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": cacheControl(rel, ext),
    "Last-Modified": st.mtime.toUTCString(),
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers); return res.end(); }
  const ae = req.headers["accept-encoding"] || "";
  const enc = /\bbr\b/.test(ae) ? "br" : /\bgzip\b/.test(ae) ? "gzip" : "";
  if (COMPRESSIBLE.has(ext) && enc && st.size > 1024) {
    const key = enc + ":" + file + ":" + st.mtimeMs;
    const reply = (buf) => {
      res.writeHead(200, { ...headers, "Content-Encoding": enc, Vary: "Accept-Encoding", "Content-Length": buf.length });
      res.end(req.method === "HEAD" ? undefined : buf);
    };
    const hit = gzCache.get(key);
    if (hit) return reply(hit);
    return fs.readFile(file, (err, raw) => {
      if (err) return sendNotFound(req, res);
      const done = (e2, out) => {
        if (e2) { res.writeHead(200, { ...headers, "Content-Length": raw.length }); return res.end(req.method === "HEAD" ? undefined : raw); }
        if (gzCache.size > 200) gzCache.clear();
        gzCache.set(key, out); reply(out);
      };
      if (enc === "br") zlib.brotliCompress(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: raw.length > 500000 ? 6 : 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }, done);
      else zlib.gzip(raw, { level: 6 }, done);
    });
  }
  res.writeHead(200, { ...headers, "Content-Length": st.size });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

function handleHttp(req, res) {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); }
  catch { res.writeHead(400); return res.end("Bad request"); }
  if (rel.toLowerCase() === "/games/origami-ops/origami-offline.html") return sendNotFound(req, res);
  if (rel === "/healthz") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("ok build " + BUILD); }
  if (rel.includes("\0") || rel.split("/").some((s) => s.startsWith("."))) return sendNotFound(req, res);
  if (rel === "/admin" || rel.startsWith("/admin/")) return handleAdmin(req, res, rel);
  if (rel.startsWith("/api/")) { if (handleApi(req, res, rel) !== false) return; res.writeHead(404); return res.end(); }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { Allow: "GET, HEAD" }); return res.end(); }

  let file = path.normalize(path.join(ROOT, rel));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return sendNotFound(req, res);

  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      if (!rel.endsWith("/")) { res.writeHead(301, { Location: rel + "/" + (new URL(req.url, "http://x").search || "") }); return res.end(); }
      file = path.join(file, "index.html");
      if (rel === "/") vidOf(req, res);
      return fs.stat(file, (e2, s2) => (e2 || !s2.isFile() ? sendNotFound(req, res) : sendFile(req, res, file, s2, rel + "index.html")));
    }
    if (err || !st.isFile()) return sendNotFound(req, res);
    if (rel === "/index.html" || rel === "/") vidOf(req, res);       // give every visitor an anonymous id (cookie) for the visit counter
    sendFile(req, res, file, st, rel);
  });
}

/* ------------------------------------------------------------------ */
/* WebSocket relay (minimal RFC 6455 implementation, text messages)    */
/* ------------------------------------------------------------------ */
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_PEERS = Number(process.env.MAX_PEERS) || 2000;
const MAX_FRAME = 256 * 1024;       // largest accepted message
const MAX_PARTNERS = 8;             // connections per peer
const MAX_MSGS_PER_SEC = 400;       // flood protection
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const peers = new Map();            // peer id -> Client

function frame(op, payload) {
  const len = payload.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | op, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([head, payload]);
}

/* Shared WebSocket plumbing: framing, ping/pong, size limits. Subclasses implement onMessage / onClose. */
class WsClient {
  constructor(socket) {
    this.socket = socket;
    this.buf = Buffer.alloc(0); this.frags = []; this.fragLen = 0; this.fragOp = 0;
    this.closed = false; this.lastSeen = Date.now(); this.winStart = Date.now(); this.winCount = 0;
    socket.on("data", (d) => this.onData(d));
    socket.on("close", () => this.cleanup());
    socket.on("error", () => this.cleanup());
  }
  sendRaw(buf) {
    if (this.closed || !this.socket.writable) return;
    if (this.socket.writableLength > 2 * 1024 * 1024) return this.cleanup(); // slow client
    this.socket.write(buf);
  }
  sendJSON(obj) { this.sendRaw(frame(1, Buffer.from(JSON.stringify(obj)))); }
  close(code) {
    if (this.closed) return;
    const p = Buffer.alloc(2); p.writeUInt16BE(code || 1000, 0);
    try { this.socket.write(frame(8, p)); this.socket.end(); } catch { /* ignore */ }
    setTimeout(() => this.cleanup(), 200);
  }
  cleanup() {
    if (this.closed) return;
    this.closed = true;
    try { this.onClose(); } catch { /* ignore */ }
    this.socket.destroy();
  }
  /* low-priority send: drops the packet instead of disconnecting when the client is slow (used for audio) */
  sendLossy(buf) {
    if (this.closed || !this.socket.writable || this.socket.writableLength > 128 * 1024) return;
    this.socket.write(buf);
  }
  onClose() { /* overridden */ }
  onMessage() { /* overridden */ }
  onBinary() { /* overridden */ }
  onData(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = !!(b[0] & 0x80), op = b[0] & 0x0f, masked = !!(b[1] & 0x80);
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) {
        if (b.length < 10) return;
        const big = b.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME)) return this.close(1009);
        len = Number(big); off = 10;
      }
      if (len > MAX_FRAME) return this.close(1009);
      if (!masked) return this.close(1002);
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4);
      const payload = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      this.buf = b.subarray(off + 4 + len);
      this.onFrame(fin, op, payload);
      if (this.closed) return;
    }
  }
  onFrame(fin, op, payload) {
    this.lastSeen = Date.now();
    if (op === 8) return this.close(1000);
    if (op === 9) return this.sendRaw(frame(10, payload));
    if (op === 10) return;
    if (op === 1 || op === 2) { this.fragOp = op; this.frags = [payload]; this.fragLen = payload.length; }
    else if (op === 0) { this.frags.push(payload); this.fragLen += payload.length; }
    else return this.close(1002);
    if (this.fragLen > MAX_FRAME) return this.close(1009);
    if (!fin) return;
    const msg = Buffer.concat(this.frags); this.frags = []; this.fragLen = 0;
    if (this.fragOp === 1) this.onMessage(msg.toString("utf8"));
    else if (this.fragOp === 2) this.onBinary(msg);
  }
}

/* ---- /relay : peer-to-peer style message relay for online games ---- */
class Client extends WsClient {
  constructor(socket, id) {
    super(socket);
    this.id = null; this.partners = new Set();
    if (!ID_RE.test(id || "")) { this.sendJSON({ t: "error", type: "invalid-id" }); return this.close(1008); }
    if (peers.has(id)) { this.sendJSON({ t: "error", type: "unavailable-id" }); return this.close(1008); }
    if (peers.size >= MAX_PEERS) { this.sendJSON({ t: "error", type: "server-error" }); return this.close(1013); }
    this.id = id; peers.set(id, this);
    this.sendJSON({ t: "open", id });
  }
  onClose() {
    if (this.id && peers.get(this.id) === this) {
      peers.delete(this.id);
      for (const pid of this.partners) {
        const other = peers.get(pid);
        if (other) { other.partners.delete(this.id); other.sendJSON({ t: "closed", src: this.id }); }
      }
    }
  }
  onMessage(text) {
    const now = Date.now();
    if (now - this.winStart > 1000) { this.winStart = now; this.winCount = 0; }
    if (++this.winCount > MAX_MSGS_PER_SEC) return this.close(1008);
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== "object" || !this.id) return;
    switch (m.t) {
      case "connect": {
        const dst = m.dst;
        const other = typeof dst === "string" ? peers.get(dst) : null;
        if (!other || other === this) return this.sendJSON({ t: "error", type: "peer-unavailable", dst });
        if (this.partners.size >= MAX_PARTNERS || other.partners.size >= MAX_PARTNERS) return this.sendJSON({ t: "error", type: "server-error", dst });
        let meta = null;
        try { const s = JSON.stringify(m.meta === undefined ? null : m.meta); if (s.length <= 1000) meta = JSON.parse(s); } catch { /* ignore */ }
        this.partners.add(dst); other.partners.add(this.id);
        other.sendJSON({ t: "incoming", src: this.id, meta });
        this.sendJSON({ t: "connected", dst });
        break;
      }
      case "data": {
        if (!this.partners.has(m.dst)) return;
        const other = peers.get(m.dst);
        if (other) other.sendJSON({ t: "data", src: this.id, d: m.d });
        break;
      }
      case "close": {
        if (!this.partners.has(m.dst)) return;
        this.partners.delete(m.dst);
        const other = peers.get(m.dst);
        if (other) { other.partners.delete(this.id); other.sendJSON({ t: "closed", src: this.id }); }
        break;
      }
      case "ping": this.sendJSON({ t: "pong" }); break;
      default: break;
    }
  }
}

/* ---- /chat : anonymous public chat room ---- */
const CHAT_MAX_CLIENTS = Number(process.env.CHAT_MAX_CLIENTS) || 500;
const CHAT_MAX_PER_IP = Number(process.env.CHAT_MAX_PER_IP) || 6;
const CHAT_DISABLED = process.env.CHAT_DISABLED === "1";
const CHAT_BANNED = (process.env.CHAT_BANNED || "").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean); // optional word filter
const CHAT_HISTORY = 100;
const chatClients = new Set();
const chatHistory = [];
const chatIps = new Map();
let chatSeq = 0;
const URL_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|ir|net|org|io|me|ly|xyz|info)\b)/i;
const cleanText = (s, max) => String(s == null ? "" : s)
  .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ")  // control + bidi tricks
  .replace(/\s+/g, " ").trim().slice(0, max);
const chatBroadcast = (obj) => { const b = frame(1, Buffer.from(JSON.stringify(obj))); for (const c of chatClients) c.sendRaw(b); };
const chatOnline = () => chatBroadcast({ t: "online", n: chatClients.size });

class ChatClient extends WsClient {
  constructor(socket, ip) {
    super(socket);
    this.ip = ip; this.name = null; this.joined = false; this.lastMsg = 0; this.recent = [];
    const n = chatIps.get(ip) || 0;
    if (CHAT_DISABLED || !settings.chat) { this.sendJSON({ t: "error", reason: "disabled" }); return this.close(1008); }
    if (chatClients.size >= CHAT_MAX_CLIENTS || n >= CHAT_MAX_PER_IP) { this.sendJSON({ t: "error", reason: "busy" }); return this.close(1013); }
    chatIps.set(ip, n + 1); this.counted = true;
  }
  onClose() {
    if (this.counted) { const n = (chatIps.get(this.ip) || 1) - 1; if (n <= 0) chatIps.delete(this.ip); else chatIps.set(this.ip, n); }
    if (this.joined) { chatClients.delete(this); chatOnline(); }
  }
  bad(text) { const t = text.toLowerCase(); return CHAT_BANNED.some((w) => t.includes(w)); }
  onMessage(text) {
    if (text.length > 2000) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "ping") return this.sendJSON({ t: "pong" });
    if (m.t === "join") {
      if (this.joined) return;
      let name = cleanText(m.name, 20);
      if (name.length < 2 || this.bad(name) || URL_RE.test(name)) return this.sendJSON({ t: "error", reason: "name" });
      const taken = new Set([...chatClients].map((c) => c.name));
      if (taken.has(name)) { let i = 2; while (taken.has(name + " " + i)) i++; name = name + " " + i; }
      this.name = name; this.joined = true; chatClients.add(this);
      this.sendJSON({ t: "welcome", name, history: chatHistory, online: chatClients.size });
      return chatOnline();
    }
    if (!this.joined) return;
    const now = Date.now();
    this.recent = this.recent.filter((t) => now - t < 10000);
    if (now - this.lastMsg < 700 || this.recent.length >= 6) return this.sendJSON({ t: "error", reason: "rate" });
    let msg;
    if (m.t === "msg") {
      const txt = cleanText(m.text, 300);
      if (!txt) return;
      if (URL_RE.test(txt)) return this.sendJSON({ t: "error", reason: "link" });
      if (this.bad(txt)) return this.sendJSON({ t: "error", reason: "banned" });
      msg = { t: "msg", id: ++chatSeq, name: this.name, text: txt, ts: now };
    } else if (m.t === "room") {
      const game = String(m.game || ""), code = String(m.code || "").toUpperCase();
      if (!/^[a-z0-9-]{1,40}$/.test(game) || !/^[A-Z0-9]{3,10}$/.test(code)) return this.sendJSON({ t: "error", reason: "room" });
      msg = { t: "msg", kind: "room", id: ++chatSeq, name: this.name, game, code, ts: now };
    } else return;
    this.lastMsg = now; this.recent.push(now);
    chatHistory.push(msg); if (chatHistory.length > CHAT_HISTORY) chatHistory.shift();
    chatBroadcast(msg);
  }
}

/* ---- /voice : voice call rooms (audio frames are forwarded through the server, no WebRTC/TURN needed) ----
   control messages are JSON text; audio is binary: client->server [1, ...mu-law bytes], server->clients [2, speakerId, ...bytes] */
const VOICE_MAX_PER_ROOM = 8;
const VOICE_MAX_CLIENTS = Number(process.env.VOICE_MAX_CLIENTS) || 200;
const VOICE_MAX_PER_IP = Number(process.env.VOICE_MAX_PER_IP) || 4;
const VOICE_DISABLED = process.env.VOICE_DISABLED === "1";
const voiceRooms = new Map();   // code -> { members: Map(id -> VoiceClient), owner: id, locked: boolean }
const voiceIps = new Map();
let voiceCount = 0;
const voiceClients = new Set();

class VoiceClient extends WsClient {
  constructor(socket, ip) {
    super(socket);
    this.ip = ip; this.room = null; this.id = 0; this.name = ""; this.muted = false; this.counted = false;
    this.winStart = Date.now(); this.winCount = 0;
    const n = voiceIps.get(ip) || 0;
    if (VOICE_DISABLED || !settings.voice) { this.sendJSON({ t: "error", reason: "disabled" }); return this.close(1008); }
    if (voiceCount >= VOICE_MAX_CLIENTS || n >= VOICE_MAX_PER_IP) { this.sendJSON({ t: "error", reason: "busy" }); return this.close(1013); }
    voiceCount++; voiceIps.set(ip, n + 1); this.counted = true; voiceClients.add(this);
  }
  onClose() {
    voiceClients.delete(this);
    if (this.counted) { voiceCount--; const n = (voiceIps.get(this.ip) || 1) - 1; if (n <= 0) voiceIps.delete(this.ip); else voiceIps.set(this.ip, n); }
    this.leaveRoom();
  }
  bcast(obj) {
    const r = voiceRooms.get(this.room); if (!r) return;
    const b = frame(1, Buffer.from(JSON.stringify(obj)));
    for (const c of r.members.values()) if (c !== this) c.sendRaw(b);
  }
  leaveRoom() {
    if (!this.room) return;
    const r = voiceRooms.get(this.room), code = this.room;
    this.bcast({ t: "left", id: this.id });
    this.room = null;
    if (!r) return;
    r.members.delete(this.id);
    if (!r.members.size) return void voiceRooms.delete(code);
    if (r.owner === this.id) {                       // hand the room to the longest-present member
      r.owner = Math.min(...r.members.keys());
      const b = frame(1, Buffer.from(JSON.stringify({ t: "owner", id: r.owner })));
      for (const c of r.members.values()) c.sendRaw(b);
    }
  }
  onMessage(text) {
    if (text.length > 600) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "ping") return this.sendJSON({ t: "pong" });
    if (m.t === "join" && !this.room) {
      const code = String(m.room || "").toUpperCase();
      if (!/^[A-Z0-9]{3,10}$/.test(code)) return this.sendJSON({ t: "error", reason: "room" });
      const name = cleanText(m.name, 20) || "مهمان";
      if (CHAT_BANNED.some((w) => name.toLowerCase().includes(w))) return this.sendJSON({ t: "error", reason: "name" });
      let r = voiceRooms.get(code);
      if (!r) { if (voiceRooms.size >= 200) return this.sendJSON({ t: "error", reason: "busy" }); r = { members: new Map(), owner: 0, locked: false, history: [] }; voiceRooms.set(code, r); }
      if (r.locked) return this.sendJSON({ t: "error", reason: "locked" });
      if (r.members.size >= VOICE_MAX_PER_ROOM) return this.sendJSON({ t: "error", reason: "full" });
      let id = 1; while (r.members.has(id)) id++;
      this.id = id; this.name = name; this.room = code; r.members.set(id, this);
      if (!r.owner) r.owner = id;
      this.sendJSON({ t: "welcome", id, owner: r.owner, locked: r.locked, chat: r.history, members: [...r.members.values()].map((c) => ({ id: c.id, name: c.name, muted: c.muted })) });
      return this.bcast({ t: "joined", id, name });
    }
    const r = this.room && voiceRooms.get(this.room);
    if (!r) return;
    if (m.t === "mute") { this.muted = !!m.m; return this.bcast({ t: "mute", id: this.id, m: this.muted }); }
    if (m.t === "chat") {                       // text chat inside the call room (last 40 messages are kept while the room exists)
      const now = Date.now();
      this.recentChat = (this.recentChat || []).filter((t) => now - t < 10000);
      if (now - (this.lastChat || 0) < 700 || this.recentChat.length >= 6) return this.sendJSON({ t: "error", reason: "rate" });
      const txt = cleanText(m.text, 300);
      if (!txt) return;
      if (URL_RE.test(txt)) return this.sendJSON({ t: "error", reason: "link" });
      if (CHAT_BANNED.some((w) => txt.toLowerCase().includes(w))) return this.sendJSON({ t: "error", reason: "banned" });
      this.lastChat = now; this.recentChat.push(now);
      const msg = { t: "chat", id: this.id, name: this.name, text: txt, ts: now };
      r.history.push(msg); if (r.history.length > 40) r.history.shift();
      const b = frame(1, Buffer.from(JSON.stringify(msg)));
      for (const c of r.members.values()) c.sendRaw(b);
      return;
    }
    if (m.t === "lock" && r.owner === this.id) {
      r.locked = !!m.v; const b = frame(1, Buffer.from(JSON.stringify({ t: "lock", v: r.locked })));
      for (const c of r.members.values()) c.sendRaw(b);
      return;
    }
    if (m.t === "kick" && r.owner === this.id) {
      const t = r.members.get(Number(m.id));
      if (t && t !== this) { t.sendJSON({ t: "kicked" }); t.close(1000); }
      return;
    }
    if (m.t === "leave") return this.close(1000);
  }
  onBinary(buf) {
    if (!this.room || buf.length < 2 || buf.length > 1400 || buf[0] !== 1) return;
    const now = Date.now();
    if (now - this.winStart > 1000) { this.winStart = now; this.winCount = 0; }
    if (++this.winCount > 60) return;                // at most ~60 audio packets per second per speaker
    const r = voiceRooms.get(this.room); if (!r || r.members.size < 2) return;
    const out = Buffer.allocUnsafe(buf.length + 1);
    out[0] = 2; out[1] = this.id; buf.copy(out, 2, 1);
    const f = frame(2, out);
    for (const c of r.members.values()) if (c !== this) c.sendLossy(f);
  }
}


/* ------------------------------------------------------------------ */
/* Settings, statistics, admin panel (cookie login) and public API      */
/* ------------------------------------------------------------------ */
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
let persistOk = true;
function loadJSON(name, fallback) { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8")); } catch { return fallback; } }
function saveJSON(name, obj) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const f = path.join(DATA_DIR, name);
    fs.writeFileSync(f + ".tmp", JSON.stringify(obj)); fs.renameSync(f + ".tmp", f); persistOk = true;
  } catch { persistOk = false; }
}
const settings = Object.assign({ chat: true, voice: true, online: true }, loadJSON("settings.json", {}));
const stats = Object.assign({ days: {}, today: "", vids: [] }, loadJSON("stats.json", {}));
const visSet = new Set(stats.vids || []);
let statsDirty = false;
const dayKey = () => new Date(Date.now() + 12600000).toISOString().slice(0, 10);   // Tehran time (UTC+3:30)
function dayRec() {
  const k = dayKey();
  if (stats.today !== k) { stats.today = k; visSet.clear(); }
  return stats.days[k] || (stats.days[k] = { v: 0, hits: 0, peak: 0, views: {} });
}
function noteVisitor(vid) { const r = dayRec(); if (vid && !visSet.has(vid)) { visSet.add(vid); r.v++; statsDirty = true; } return r; }
function noteView(vid, key) { const r = noteVisitor(vid); r.hits++; r.views[key] = (r.views[key] || 0) + 1; statsDirty = true; }
function pruneDays() { const keys = Object.keys(stats.days).sort(); while (keys.length > 120) delete stats.days[keys.shift()]; }
setInterval(() => {
  if (!statsDirty) return;
  statsDirty = false; pruneDays(); stats.vids = [...visSet].slice(-20000); saveJSON("stats.json", stats);
}, 30000).unref();

const getCookie = (req, name) => { const m = new RegExp("(?:^|;\\s*)" + name + "=([^;]+)").exec(req.headers.cookie || ""); return m ? m[1] : ""; };
const isHttps = (req) => String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" || !!req.socket.encrypted;
const ipOf = (req) => String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?";
const newId = (n = 12) => crypto.randomBytes(n).toString("hex");
function cookieHeader(req, name, value, maxAge, strict) {
  return name + "=" + value + "; Path=/; Max-Age=" + maxAge + "; HttpOnly; SameSite=" + (strict ? "Strict" : "Lax") + (isHttps(req) ? "; Secure" : "");
}
function vidOf(req, res) {
  let v = getCookie(req, "gx_vid");
  if (!/^[a-f0-9]{16,40}$/.test(v)) { v = newId(10); if (res) res.setHeader("Set-Cookie", cookieHeader(req, "gx_vid", v, 31536000, false)); }
  return v;
}

/* ---- admin sessions ---- */
const sessions = new Map();           // token -> expiry
const loginFails = new Map();         // ip -> [timestamps]
const sha = (x) => crypto.createHash("sha256").update(String(x)).digest();
const isAdmin = (req) => { const t = getCookie(req, "gx_admin"); const e = sessions.get(t); if (!e) return false; if (e < Date.now()) { sessions.delete(t); return false; } return true; };
function readBody(req, res, max, cb) {
  let n = 0; const chunks = [];
  req.on("data", (c) => { n += c.length; if (n > max) { req.destroy(); return; } chunks.push(c); });
  req.on("end", () => { let o = null; try { o = JSON.parse(Buffer.concat(chunks).toString("utf8") || "null"); } catch { /* ignore */ } cb(o); });
  req.on("error", () => { try { res.writeHead(400); res.end(); } catch { /* ignore */ } });
}
const sendJSON = (res, code, obj, extra) => { res.writeHead(code, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, extra || {})); res.end(JSON.stringify(obj)); };

const LOGIN_HTML = `<!doctype html><html lang="fa" dir="rtl" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ورود مدیر</title>
<link rel="stylesheet" href="/css/tokens.css"><style>@font-face{font-family:"Vazirmatn";src:url(/fonts/vazirmatn.woff2) format("woff2");font-weight:100 900}
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--bg,#0f1117);color:var(--text,#e8ecf5);font-family:Vazirmatn,system-ui,sans-serif}
form{width:min(380px,92vw);padding:28px;border-radius:24px;background:var(--surface,#161922);border:1px solid var(--border,#272c3a);display:grid;gap:12px}
h1{margin:0 0 4px;font-size:1.4rem}input{min-height:48px;padding:0 14px;border-radius:14px;border:1px solid var(--border,#272c3a);background:var(--raised,#1e222d);color:inherit;font:inherit;font-size:16px;direction:ltr;text-align:left}
button{min-height:48px;border-radius:14px;background:var(--accent,#6d7cff);color:#fff;font:inherit;font-weight:800;border:0;cursor:pointer}p{margin:0;color:#ff8a8a;min-height:1.2em;font-size:.9rem}</style></head>
<body><form id="f"><h1>ورود به پنل مدیریت</h1><input id="p" type="password" placeholder="رمز عبور" autocomplete="current-password" autofocus><button>ورود</button><p id="e"></p></form>
<script>document.getElementById("f").addEventListener("submit",async e=>{e.preventDefault();const r=await fetch("/admin/login",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"gx"},body:JSON.stringify({password:document.getElementById("p").value})});
if(r.ok)location.reload();else document.getElementById("e").textContent=r.status===429?"تلاش‌های زیاد؛ چند دقیقه بعد دوباره امتحان کن.":"رمز اشتباه است."})</script></body></html>`;

function statsReport() {
  const days = Object.keys(stats.days).sort();
  const sum = (arr, f) => arr.reduce((a, k) => a + (stats.days[k][f] || 0), 0);
  const last = (n) => days.slice(-n);
  const agg = {}; for (const k of last(30)) for (const [key, n] of Object.entries(stats.days[k].views || {})) agg[key] = (agg[key] || 0) + n;
  const today = dayRec();
  const yk = new Date(Date.now() + 12600000 - 86400000).toISOString().slice(0, 10);
  return {
    online: liveConns.size, peakToday: today.peak, today: { v: today.v, hits: today.hits },
    yesterday: (stats.days[yk] || {}).v || 0, last7: sum(last(7), "v"), last30: sum(last(30), "v"), hits30: sum(last(30), "hits"),
    days: last(14).map((k) => ({ d: k, v: stats.days[k].v, hits: stats.days[k].hits })),
    views: Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, n]) => ({ k, n })),
    live: { chat: chatClients.size, voiceUsers: voiceCount, voiceRooms: voiceRooms.size, relay: peers.size },
    settings, persist: persistOk, uptime: Math.round(process.uptime()), rssMB: Math.round(process.memoryUsage().rss / 1048576),
  };
}

function applySettings(patch) {
  for (const k of ["chat", "voice", "online"]) if (typeof patch[k] === "boolean") settings[k] = patch[k];
  saveJSON("settings.json", settings);
  if (!settings.chat) for (const c of [...chatClients]) { c.sendJSON({ t: "error", reason: "disabled" }); c.close(1008); }
  if (!settings.voice) for (const c of [...voiceClients]) { c.sendJSON({ t: "error", reason: "disabled" }); c.close(1008); }
  liveDirty = true;
}

/* returns true when the request was handled */
function handleAdmin(req, res, rel) {
  if (rel === "/admin") { res.writeHead(301, { Location: "/admin/" }); res.end(); return; }
  const post = req.method === "POST";
  if (rel === "/admin/login" && post) {
    const ip = ipOf(req), now = Date.now();
    const fails = (loginFails.get(ip) || []).filter((t) => now - t < 600000);
    if (fails.length >= 5) return sendJSON(res, 429, { error: "rate" });
    return readBody(req, res, 400, (o) => {
      const ok = o && typeof o.password === "string" && crypto.timingSafeEqual(sha(o.password), sha(ADMIN_PASSWORD));
      if (!ok) { fails.push(now); loginFails.set(ip, fails); return sendJSON(res, 401, { error: "bad" }); }
      loginFails.delete(ip);
      const tok = newId(24); sessions.set(tok, now + 12 * 3600000);
      sendJSON(res, 200, { ok: true }, { "Set-Cookie": cookieHeader(req, "gx_admin", tok, 43200, true) });
    });
  }
  const authed = isAdmin(req);
  if (rel === "/admin/logout" && post) { sessions.delete(getCookie(req, "gx_admin")); return sendJSON(res, 200, { ok: true }, { "Set-Cookie": "gx_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict" }); }
  if (rel === "/admin/" || rel === "/admin/index.html") {
    if (!authed) { res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }); return void res.end(LOGIN_HTML); }
    return fs.readFile(path.join(ROOT, "admin", "index.html"), (e, b) => { res.writeHead(e ? 404 : 200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }); res.end(e ? "404" : b); });
  }
  if (!authed) return sendJSON(res, 401, { error: "auth" });
  if (post && req.headers["x-requested-with"] !== "gx") return sendJSON(res, 403, { error: "csrf" });
  if (rel === "/admin/generator.html") return fs.readFile(path.join(ROOT, "admin", "generator.html"), (e, b) => { res.writeHead(e ? 404 : 200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" }); res.end(e ? "404" : b); });
  if (rel === "/admin/api/stats" && req.method === "GET") return sendJSON(res, 200, statsReport());
  if (rel === "/admin/api/settings" && post) return readBody(req, res, 400, (o) => { if (!o || typeof o !== "object") return sendJSON(res, 400, { error: "bad" }); applySettings(o); sendJSON(res, 200, { ok: true, settings }); });
  if (rel === "/admin/api/reset-stats" && post) { stats.days = {}; visSet.clear(); statsDirty = true; saveJSON("stats.json", { days: {}, today: "", vids: [] }); return sendJSON(res, 200, { ok: true }); }
  sendJSON(res, 404, { error: "notfound" });
}

/* public API: config for the page + page-view beacons */
function handleApi(req, res, rel) {
  if (rel === "/api/config" && req.method === "GET") {
    return sendJSON(res, 200, { chat: settings.chat && !CHAT_DISABLED, voice: settings.voice && !VOICE_DISABLED, online: settings.online, n: settings.online ? liveConns.size : null });
  }
  if (rel === "/api/hit" && req.method === "POST") {
    const vid = vidOf(req, res);
    const hits = hitRate.get(vid) || []; const now = Date.now(); const recent = hits.filter((t) => now - t < 60000);
    if (recent.length >= 40) { res.writeHead(204); return void res.end(); }
    recent.push(now); hitRate.set(vid, recent);
    return readBody(req, res, 300, (o) => {
      const k = o && typeof o.k === "string" ? o.k : "";
      if (/^(view|game|act):[\w:\-\u0600-\u06FF ]{1,40}$/.test(k)) noteView(vid, k);
      res.writeHead(204); res.end();
    });
  }
  return false;
}
const hitRate = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of hitRate) if (!v.some((t) => now - t < 60000)) hitRate.delete(k); }, 120000).unref();


/* ---- /live : presence (how many people are on the site) + pushes the public config to every open page ---- */
const liveConns = new Map();          // visitor id -> Set(LiveClient)
let liveDirty = true, liveLastN = -1;
const liveClients = new Set();
class LiveClient extends WsClient {
  constructor(socket, vid) {
    super(socket);
    this.vid = vid; this.counted = false;
    if (liveClients.size >= 3000 || (liveConns.get(vid) || new Set()).size >= 6) return this.close(1013);
    liveClients.add(this); this.counted = true;
    let set = liveConns.get(vid); if (!set) liveConns.set(vid, (set = new Set())); set.add(this);
    noteVisitor(vid); liveDirty = true;
    this.pushCfg();
  }
  cfg() { return { t: "cfg", chat: settings.chat && !CHAT_DISABLED, voice: settings.voice && !VOICE_DISABLED, online: settings.online, n: settings.online ? liveConns.size : null }; }
  pushCfg() { this.sendJSON(this.cfg()); }
  onClose() {
    if (!this.counted) return;
    liveClients.delete(this);
    const set = liveConns.get(this.vid); if (set) { set.delete(this); if (!set.size) liveConns.delete(this.vid); }
    liveDirty = true;
  }
  onMessage(text) { if (text.length > 200) return; /* clients only keep the socket open */ }
}
setInterval(() => {
  const n = liveConns.size;
  const rec = dayRec(); if (n > rec.peak) { rec.peak = n; statsDirty = true; }
  if (!liveDirty && n === liveLastN) return;
  liveDirty = false; liveLastN = n;
  for (const c of liveClients) c.pushCfg();
}, 3000).unref();

const origamiOnline = require("./origami-online/relay.cjs");
const swingverseScene = require("./swingverse-scene.cjs");
const server = http.createServer((req, res) => {
  if (swingverseScene(req, res)) return;
  if (origamiOnline.matches(req.url)) return origamiOnline.request(req, res);
  return handleHttp(req, res);
});
server.on("upgrade", (req, socket, head) => {
  if (origamiOnline.matches(req.url)) return origamiOnline.upgrade(req, socket, head);
  let u;
  try { u = new URL(req.url, "http://x"); } catch { return socket.destroy(); }
  const key = req.headers["sec-websocket-key"];
  const path_ = u.pathname;
  if ((path_ !== "/relay" && path_ !== "/chat" && path_ !== "/voice" && path_ !== "/live") || String(req.headers.upgrade || "").toLowerCase() !== "websocket" || !key) return socket.destroy();
  const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
  socket.setNoDelay(true);
  if (path_ === "/live") { const v = getCookie(req, "gx_vid"); new LiveClient(socket, /^[a-f0-9]{16,40}$/.test(v) ? v : newId(10)); }
  else if (path_ === "/chat") new ChatClient(socket, ipOf(req));
  else if (path_ === "/voice") new VoiceClient(socket, ipOf(req));
  else new Client(socket, u.searchParams.get("id"));
});

// Keep connections alive through proxies and drop dead ones.
setInterval(() => {
  const now = Date.now();
  for (const c of peers.values()) {
    if (now - c.lastSeen > 70000) c.cleanup();
    else c.sendRaw(frame(9, Buffer.alloc(0)));
  }
  for (const c of chatClients) {
    if (now - c.lastSeen > 70000) c.cleanup();
    else c.sendRaw(frame(9, Buffer.alloc(0)));
  }
  for (const c of voiceClients) {
    if (now - c.lastSeen > 70000) c.cleanup();
    else c.sendRaw(frame(9, Buffer.alloc(0)));
  }
  for (const c of liveClients) {
    if (now - c.lastSeen > 70000) c.cleanup();
    else c.sendRaw(frame(9, Buffer.alloc(0)));
  }
}, 25000).unref();

server.listen(PORT, "0.0.0.0", () => console.log("Game portal + Origami online v4 listening on port " + PORT));
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { server.close(); process.exit(0); });
