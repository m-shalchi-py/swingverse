/*
  RelayPeer: a drop-in replacement for the small part of PeerJS that games use
  (new Peer(id), peer.on, peer.connect, conn.on/send/close, peer.destroy).
  Instead of WebRTC it talks to the portal server over WebSocket (/relay),
  so it works on any network that can open the site: no STUN/TURN needed.
  Messages must be JSON-serializable (plain objects, arrays, numbers, strings).
  Usage in a game:  <script src="/sdk/relay-peer.js"></script>  then  new window.__RelayPeer(id)
*/
(function () {
  "use strict";

  function Emitter() { this._h = Object.create(null); }
  Emitter.prototype.on = function (e, f) { (this._h[e] || (this._h[e] = [])).push(f); return this; };
  Emitter.prototype.off = function (e, f) {
    var l = this._h[e]; if (!l) return this;
    this._h[e] = l.filter(function (x) { return x !== f; }); return this;
  };
  Emitter.prototype.emit = function (e, a) {
    var l = this._h[e]; if (!l) return;
    l.slice().forEach(function (f) { try { f(a); } catch (x) { console.error(x); } });
  };

  function inherit(C) { C.prototype = Object.create(Emitter.prototype); C.prototype.constructor = C; }

  /* ---- one connection between two peers ---- */
  function Conn(peer, remote, meta, opts) {
    Emitter.call(this);
    this._peer = peer; this.peer = remote; this.metadata = meta;
    this.label = (opts && opts.label) || ""; this.open = false; this._closed = false;
  }
  inherit(Conn);
  Object.defineProperty(Conn.prototype, "dataChannel", {
    get: function () { var ws = this._peer._ws; return { bufferedAmount: ws ? ws.bufferedAmount : 0 }; },
  });
  Conn.prototype.send = function (data) {
    if (!this.open) throw new Error("Connection is not open");
    this._peer._tx({ t: "data", dst: this.peer, d: data });
  };
  Conn.prototype.close = function () {
    if (this._closed) return;
    this._closed = true;
    var wasOpen = this.open; this.open = false;
    if (wasOpen) this._peer._tx({ t: "close", dst: this.peer });
    if (this._peer._conns[this.peer] === this) delete this._peer._conns[this.peer];
    this.emit("close");
  };

  /* ---- the peer (one WebSocket to the server) ---- */
  function randomId() {
    var a = "abcdefghijklmnopqrstuvwxyz0123456789", out = "p-";
    for (var i = 0; i < 14; i++) out += a[Math.floor(Math.random() * a.length)];
    return out;
  }
  function Peer(id, opts) {
    Emitter.call(this);
    var self = this;
    if (id && typeof id === "object") { opts = id; id = undefined; }   // new Peer(options)
    if (!id) id = randomId();
    this._opts = opts;
    this.id = id; this.open = false; this.disconnected = false; this.destroyed = false;
    this._conns = Object.create(null); this._queue = []; this._failed = false;
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    var url = (opts && opts.relayUrl) || (proto + "//" + location.host + "/relay?id=" + encodeURIComponent(id));
    var ws;
    try { ws = new WebSocket(url); }
    catch (e) { setTimeout(function () { self.emit("error", { type: "network", message: String(e) }); }, 0); return; }
    this._ws = ws;
    ws.onopen = function () { var q = self._queue; self._queue = []; q.forEach(function (m) { ws.send(m); }); };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      self._rx(m);
    };
    ws.onerror = function () { if (!self.destroyed) self.emit("error", { type: "socket-error" }); };
    ws.onclose = function () {
      if (self.destroyed) return;
      if (!self.open && !self._failed) self.emit("error", { type: "socket-closed" });
      self.open = false; self.disconnected = true;
      Object.keys(self._conns).forEach(function (k) {
        var c = self._conns[k]; delete self._conns[k];
        if (c && !c._closed) { c._closed = true; c.open = false; c.emit("close"); }
      });
      self.emit("disconnected", self.id);
    };
  }
  inherit(Peer);

  Peer.prototype._tx = function (obj) {
    var s = JSON.stringify(obj), ws = this._ws;
    if (!ws) return;
    if (ws.readyState === 1) ws.send(s);
    else if (ws.readyState === 0) this._queue.push(s);
  };

  Peer.prototype._rx = function (m) {
    var self = this, c;
    switch (m.t) {
      case "open":
        this.open = true; this.emit("open", this.id); break;
      case "error":
        this._failed = true;
        if (m.type === "peer-unavailable" && m.dst && this._conns[m.dst]) {
          c = this._conns[m.dst]; c._closed = true; delete this._conns[m.dst];
        }
        this.emit("error", { type: m.type || "server-error" });
        break;
      case "connected":
        c = this._conns[m.dst];
        if (c && !c.open && !c._closed) { c.open = true; setTimeout(function () { c.emit("open"); }, 0); }
        break;
      case "incoming":
        c = new Conn(this, m.src, m.meta, {});
        c.open = true; this._conns[m.src] = c;
        this.emit("connection", c);
        setTimeout(function () { c.emit("open"); }, 0);
        break;
      case "data":
        c = this._conns[m.src];
        if (c && c.open) c.emit("data", m.d);
        break;
      case "closed":
        c = this._conns[m.src];
        if (c) { delete this._conns[m.src]; c._closed = true; c.open = false; c.emit("close"); }
        break;
      default: break;
    }
  };

  Peer.prototype.connect = function (remote, opts) {
    var c = new Conn(this, remote, opts && opts.metadata, opts);
    this._conns[remote] = c;
    this._tx({ t: "connect", dst: remote, meta: opts && opts.metadata });
    return c;
  };

  Peer.prototype.reconnect = function () {
    if (this.destroyed || this.open) return;
    var old = this._ws; this._ws = null;
    try { if (old) { old.onclose = old.onerror = old.onmessage = null; old.close(); } } catch (e) { /* ignore */ }
    var self = this, proto = location.protocol === "https:" ? "wss:" : "ws:";
    var ws = new WebSocket(proto + "//" + location.host + "/relay?id=" + encodeURIComponent(this.id));
    this._ws = ws; this.disconnected = false; this._failed = false;
    ws.onmessage = function (ev) { var m; try { m = JSON.parse(ev.data); } catch (e) { return; } self._rx(m); };
    ws.onerror = function () { if (!self.destroyed) self.emit("error", { type: "socket-error" }); };
    ws.onclose = function () { if (!self.destroyed && self._ws === ws) { self.open = false; self.disconnected = true; self.emit("disconnected", self.id); } };
  };

  Peer.prototype.destroy = function () {
    if (this.destroyed) return;
    this.destroyed = true; this.open = false;
    var self = this;
    Object.keys(this._conns).forEach(function (k) { var c = self._conns[k]; c._closed = true; c.open = false; });
    this._conns = Object.create(null);
    try { if (this._ws) this._ws.close(); } catch (e) { /* ignore */ }
    this.emit("close");
  };

  window.__RelayPeer = Peer;
})();
