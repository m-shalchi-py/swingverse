/*
  تماس صوتی: صدا از طریق همین سرور (/voice) بین اتاق‌ها پخش می‌شود؛ بدون WebRTC و بدون STUN/TURN.
  - ضبط: میکروفون -> AudioWorklet -> نمونه‌برداری ۱۶ کیلوهرتز -> فشرده‌سازی µ-law (۱۲۸ kbps فقط هنگام صحبت)
  - پخش: هر گوینده یک بافر کوچک (jitter buffer) دارد و با Web Audio پخش می‌شود.
  - تماس در همان صفحه‌ی سایت می‌ماند، پس وقتی وارد بازی می‌شوی هم قطع نمی‌شود.
*/
(function () {
  "use strict";

  var RATE = 16000;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fa(n) { try { return Number(n).toLocaleString("fa"); } catch (e) { return String(n); } }
  function say(msg) { if (typeof toast === "function") toast(msg); }
  function hue(name) { var x = 0; for (var i = 0; i < name.length; i++) x = (x * 31 + name.charCodeAt(i)) >>> 0; return x % 360; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* ignore */ } return null; }

  /* ---------------------------------------------------------------- codec */
  // این تابع هم داخل AudioWorklet اجرا می‌شود (با toString) و هم در حالت جایگزین روی صفحه؛ پس باید خودکفا باشد.
  function createEncoder(inRate) {
    var OUT = 16000, FRAME = 640, ratio = inRate / OUT;
    var acc = 0, cnt = 0, t = 0, buf = new Uint8Array(FRAME), n = 0, sumSq = 0;
    var self = { onFrame: null };
    function ulaw(s) {
      var sign = (s >> 8) & 0x80;
      if (sign) s = -s;
      if (s > 32635) s = 32635;
      s += 0x84;
      var exp = 7;
      for (var mask = 0x4000; (s & mask) === 0 && exp > 0; exp--, mask >>= 1) { /* find segment */ }
      var man = (s >> (exp + 3)) & 0x0f;
      return ~(sign | (exp << 4) | man) & 0xff;
    }
    self.push = function (x) {
      for (var i = 0; i < x.length; i++) {
        acc += x[i]; cnt++; t++;
        if (t >= ratio) {
          t -= ratio;
          var v = acc / cnt; acc = 0; cnt = 0;
          if (v > 1) v = 1; else if (v < -1) v = -1;
          sumSq += v * v;
          buf[n++] = ulaw((v * 32767) | 0);
          if (n === FRAME) {
            var f = buf, level = Math.sqrt(sumSq / FRAME);
            buf = new Uint8Array(FRAME); n = 0; sumSq = 0;
            if (self.onFrame) self.onFrame(f, level);
          }
        }
      }
    };
    return self;
  }
  var WORKLET_SRC = createEncoder.toString() +
    ";\nclass VoiceCap extends AudioWorkletProcessor{constructor(){super();var s=this;this.e=createEncoder(sampleRate);" +
    "this.e.onFrame=function(f,l){s.port.postMessage({f:f.buffer,l:l},[f.buffer]);};}" +
    "process(inputs){var c=inputs[0]&&inputs[0][0];if(c)this.e.push(c);return true;}}" +
    "registerProcessor('voice-cap',VoiceCap);";

  var ULAW = new Float32Array(256);
  (function () {
    for (var i = 0; i < 256; i++) {
      var u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 15;
      var s = (((man << 3) + 0x84) << exp) - 0x84;
      ULAW[i] = (sign ? -s : s) / 32768;
    }
  })();

  /* ---------------------------------------------------------------- state */
  var S = {
    ws: null, ctx: null, stream: null, master: null, analyser: null, node: null, proc: null, zero: null,
    inCall: false, joining: false, hasMic: false, muted: false, id: 0, owner: 0, locked: false, room: "", name: "",
    members: new Map(), play: {}, hang: 0, nf: 0.005, sent: 0, recv: 0, speakingMe: false, pinger: null, ui: null,
    ptt: false, pttHeld: false, tab: "members", unread: 0, vol: {}, lmute: {}, open: {}, lastLevel: 0, meter: 0,
  };
  var el = {};
  var built = false;

  /* ---------------------------------------------------------------- icons */
  var IC = {
    mic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    micOff: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M9 9v2a3 3 0 0 0 5 2.2M15 9.3V6a3 3 0 0 0-5.7-1.3"/><path d="M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v3"/></svg>',
    leave: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17l-5-5 5-5M5 12h11"/><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.2A8 8 0 1 1 21 12z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
    volOff: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="transform:scaleX(-1)"><path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4z"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  /* ---------------------------------------------------------------- UI */
  function build() {
    if (built) return; built = true;
    var panel = h("div", "vpanel"); panel.id = "vpanel"; panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "تماس صوتی");
    var head = h("div", "vpanel__head"); head.appendChild(h("h3", "", "تماس صوتی"));
    el.x = h("button", "vpanel__x"); el.x.type = "button"; el.x.setAttribute("aria-label", "بستن"); el.x.innerHTML = IC.close; head.appendChild(el.x);

    el.setup = h("div", "vpanel__setup");
    var l1 = h("label", "", "اسم شما"); l1.setAttribute("for", "vName");
    el.name = h("input"); el.name.id = "vName"; el.name.maxLength = 20; el.name.autocomplete = "off"; el.name.placeholder = "مثلاً: خلبان-۱۲";
    var l2 = h("label", "", "کد اتاق"); l2.setAttribute("for", "vCode");
    var row = h("div", "vrow");
    el.code = h("input"); el.code.id = "vCode"; el.code.maxLength = 10; el.code.dir = "ltr"; el.code.autocomplete = "off"; el.code.placeholder = "مثلاً K7M2Q"; el.code.setAttribute("autocapitalize", "characters");
    el.newCode = h("button", "btn btn--soft", "ساخت کد"); el.newCode.type = "button";
    row.appendChild(el.code); row.appendChild(el.newCode);
    el.join = h("button", "btn btn--primary vjoin", "ورود به تماس"); el.join.type = "button";
    el.err = h("p", "vpanel__err"); el.err.hidden = true;
    var tip = h("p", "muted vtip", "یک نفر «ساخت کد» را می‌زند و کد را برای بقیه می‌فرستد (تا ۸ نفر). بهتر است هدفون بزنی تا صدای بازی دوباره به میکروفون نیفتد.");
    el.setup.appendChild(l1); el.setup.appendChild(el.name); el.setup.appendChild(l2); el.setup.appendChild(row); el.setup.appendChild(el.join); el.setup.appendChild(el.err); el.setup.appendChild(tip);

    el.call = h("div", "vpanel__call"); el.call.hidden = true;
    var codeRow = h("div", "vcode");
    codeRow.appendChild(h("span", "muted", "کد اتاق"));
    el.codeShow = h("strong", ""); el.codeShow.dir = "ltr";
    el.copy = h("button", "vmini"); el.copy.type = "button"; el.copy.title = "کپی لینک دعوت"; el.copy.setAttribute("aria-label", "کپی لینک دعوت"); el.copy.innerHTML = IC.copy;
    el.lock = h("button", "vmini"); el.lock.type = "button"; el.lock.title = "قفل اتاق"; el.lock.setAttribute("aria-label", "قفل اتاق"); el.lock.innerHTML = IC.lock; el.lock.hidden = true;
    codeRow.appendChild(el.codeShow); codeRow.appendChild(el.copy); codeRow.appendChild(el.lock);
    /* تب‌ها: اعضا / گفتگو */
    var tabs = h("div", "vtabs"); tabs.setAttribute("role", "tablist");
    el.tabMembers = h("button", "vtab on", "اعضا"); el.tabMembers.type = "button"; el.tabMembers.setAttribute("role", "tab");
    el.tabChat = h("button", "vtab"); el.tabChat.type = "button"; el.tabChat.setAttribute("role", "tab"); el.tabChat.appendChild(document.createTextNode("گفتگو"));
    el.tabBadge = h("b", "vbadge"); el.tabBadge.hidden = true; el.tabChat.appendChild(el.tabBadge);
    tabs.appendChild(el.tabMembers); tabs.appendChild(el.tabChat);

    el.list = h("ul", "vmembers"); el.list.setAttribute("aria-live", "polite");

    el.chatPane = h("div", "vchat"); el.chatPane.hidden = true;
    el.msgs = h("div", "vchat__list"); el.msgs.setAttribute("role", "log"); el.msgs.setAttribute("aria-live", "polite"); el.msgs.setAttribute("aria-label", "گفتگوی اتاق");
    el.chatForm = h("form", "vchat__form");
    el.chatInput = h("input"); el.chatInput.maxLength = 300; el.chatInput.autocomplete = "off"; el.chatInput.placeholder = "پیام برای اتاق…"; el.chatInput.setAttribute("aria-label", "پیام"); el.chatInput.setAttribute("enterkeyhint", "send");
    el.chatSend = h("button", "vchat__send"); el.chatSend.type = "submit"; el.chatSend.setAttribute("aria-label", "ارسال"); el.chatSend.innerHTML = IC.send;
    el.chatForm.appendChild(el.chatInput); el.chatForm.appendChild(el.chatSend);
    el.chatPane.appendChild(el.msgs); el.chatPane.appendChild(el.chatForm);

    var ctrl = h("div", "vctrl");
    el.mic = h("button", "vmic"); el.mic.type = "button";
    el.leave = h("button", "vleave"); el.leave.type = "button"; el.leave.innerHTML = IC.leave + "<span>خروج</span>";
    ctrl.appendChild(el.mic); ctrl.appendChild(el.leave);

    var opts = h("div", "vopts");
    el.ptt = h("button", "vchip"); el.ptt.type = "button"; el.ptt.setAttribute("aria-pressed", "false"); el.ptt.title = "میکروفون فقط وقتی دکمه یا Space را نگه داری باز باشد";
    el.ptt.textContent = "فشار و صحبت (Space)";
    var meter = h("div", "vmeter"); meter.title = "سطح صدای میکروفون تو"; el.meterFill = h("i"); meter.appendChild(el.meterFill);
    opts.appendChild(el.ptt); opts.appendChild(meter);
    el.note = h("p", "muted vtip"); el.note.hidden = true;
    el.call.appendChild(codeRow); el.call.appendChild(tabs); el.call.appendChild(el.list); el.call.appendChild(el.chatPane); el.call.appendChild(ctrl); el.call.appendChild(opts); el.call.appendChild(el.note);

    panel.appendChild(head); panel.appendChild(el.setup); panel.appendChild(el.call);
    document.body.appendChild(panel); el.panel = panel;

    /* نوار کوچک وقتی در تماس هستی و پنل بسته است */
    var pill = h("div", "vpill"); pill.id = "vpill"; pill.hidden = true;
    el.pillDot = h("i", "vpill__dot");
    el.pillOpen = h("button", "vpill__open"); el.pillOpen.type = "button";
    el.pillMic = h("button", "vpill__btn"); el.pillMic.type = "button"; el.pillMic.setAttribute("aria-label", "میکروفون");
    el.pillLeave = h("button", "vpill__btn vpill__btn--leave"); el.pillLeave.type = "button"; el.pillLeave.setAttribute("aria-label", "خروج از تماس"); el.pillLeave.innerHTML = IC.leave;
    el.pillBadge = h("b", "vbadge"); el.pillBadge.hidden = true;
    pill.appendChild(el.pillDot); pill.appendChild(el.pillOpen); pill.appendChild(el.pillBadge); pill.appendChild(el.pillMic); pill.appendChild(el.pillLeave);
    document.body.appendChild(pill); el.pill = pill;

    el.x.addEventListener("click", closePanel);
    el.newCode.addEventListener("click", function () { el.code.value = randomCode(); el.code.focus(); });
    el.code.addEventListener("input", function () { el.code.value = el.code.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase(); });
    el.join.addEventListener("click", join);
    el.code.addEventListener("keydown", function (e) { if (e.key === "Enter") join(); });
    el.name.addEventListener("keydown", function (e) { if (e.key === "Enter") join(); });
    el.leave.addEventListener("click", leave); el.pillLeave.addEventListener("click", leave);
    bindMic(el.mic); bindMic(el.pillMic);
    el.tabMembers.addEventListener("click", function () { setTab("members"); });
    el.tabChat.addEventListener("click", function () { setTab("chat"); });
    el.ptt.addEventListener("click", function () {
      S.ptt = !S.ptt; S.pttHeld = false; S.hang = 0; S.speakingMe = false; store("gx:ptt", S.ptt ? "1" : "0"); render();
      say(S.ptt ? "حالت «فشار و صحبت» روشن شد (نگه داشتن Space یا دکمه‌ی میکروفون)" : "حالت «فشار و صحبت» خاموش شد");
    });
    el.chatForm.addEventListener("submit", function (e) {
      e.preventDefault(); var v = el.chatInput.value.trim(); if (!v || !S.inCall) return;
      send({ t: "chat", text: v }); el.chatInput.value = "";
    });
    el.list.addEventListener("input", function (e) {
      var r = e.target.closest && e.target.closest("[data-vol]"); if (!r) return;
      var id = Number(r.getAttribute("data-vol")); S.vol[id] = Number(r.value) / 100; applyGain(id);
    });
    document.addEventListener("keydown", function (e) {
      if (!S.ptt || !S.inCall || e.code !== "Space" || e.repeat || isTyping(e.target)) return;
      e.preventDefault(); pttSet(true);
    });
    document.addEventListener("keyup", function (e) { if (S.ptt && e.code === "Space") pttSet(false); });
    window.addEventListener("blur", function () { if (S.ptt) pttSet(false); });
    S.ptt = store("gx:ptt") === "1";
    el.pillOpen.addEventListener("click", openPanel);
    el.copy.addEventListener("click", function () { copyText(location.origin + "/#/voice/" + S.room, "لینک دعوت کپی شد"); });
    el.lock.addEventListener("click", function () { send({ t: "lock", v: !S.locked }); });
    el.list.addEventListener("click", function (e) {
      var k = e.target.closest("[data-kick]"); if (k) { send({ t: "kick", id: Number(k.getAttribute("data-kick")) }); return; }
      var v = e.target.closest("[data-voltoggle]"); if (v) { var id = Number(v.getAttribute("data-voltoggle")); S.open[id] = !S.open[id]; render(); return; }
      var mu = e.target.closest("[data-lmute]"); if (mu) { var id2 = Number(mu.getAttribute("data-lmute")); S.lmute[id2] = !S.lmute[id2]; applyGain(id2); render(); }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !el.panel.hidden) closePanel(); });
    document.addEventListener("pointerdown", function (e) {
      if (el.panel.hidden) return;
      if (el.panel.contains(e.target) || (e.target.closest && e.target.closest("#voiceBtn"))) return;
      closePanel();
    });
    setInterval(tickUI, 120);
  }

  function isTyping(t) { return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); }
  function bindMic(btn) {          // کلیک = بستن/باز کردن میکروفون؛ در حالت «فشار و صحبت» نگه داشتن = صحبت
    btn.addEventListener("click", function () { if (!S.ptt) toggleMute(); });
    btn.addEventListener("pointerdown", function (e) { if (S.ptt && S.inCall && S.hasMic) { e.preventDefault(); pttSet(true); } });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { btn.addEventListener(ev, function () { if (S.ptt) pttSet(false); }); });
  }
  function pttSet(v) {
    if (S.pttHeld === v) return;
    S.pttHeld = v; if (!v) { S.hang = 0; S.speakingMe = false; }
    if (built) { el.mic.classList.toggle("hold", v); el.pillMic.classList.toggle("hold", v); }
  }
  function applyGain(id) {
    var st = S.play[id]; if (!st || !st.gain) return;
    st.gain.gain.value = S.lmute[id] ? 0 : (S.vol[id] != null ? S.vol[id] : 1);
  }
  function setTab(t) {
    S.tab = t; if (t === "chat") S.unread = 0;
    el.tabMembers.classList.toggle("on", t === "members"); el.tabChat.classList.toggle("on", t === "chat");
    el.list.hidden = t !== "members"; el.chatPane.hidden = t !== "chat";
    updateBadges();
    if (t === "chat") { el.msgs.scrollTop = el.msgs.scrollHeight; try { el.chatInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function updateBadges() {
    var n = S.unread, txt = n > 9 ? "۹+" : fa(n);
    [el.tabBadge, el.pillBadge].forEach(function (b) { if (!b) return; b.hidden = !n; b.textContent = txt; });
    var btn = $("#voiceBtn"); if (btn) btn.classList.toggle("unread", n > 0);
  }
  function addChat(m) {
    var mine = m.id === S.id;
    var row = h("div", "vc" + (mine ? " vc--mine" : ""));
    var top = h("div", "vc__top"); var nm = h("b", "vc__name", m.name); nm.style.setProperty("--h", hue(m.name));
    top.appendChild(nm); top.appendChild(h("time", "vc__time", new Date(m.ts).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })));
    row.appendChild(top); row.appendChild(h("p", "vc__text", m.text));
    pushRow(row);
  }
  function addSys(text) { pushRow(h("div", "vc__sys", text)); }
  function pushRow(row) {
    var L = el.msgs, near = L.scrollHeight - L.scrollTop - L.clientHeight < 80;
    L.appendChild(row); while (L.children.length > 120) L.removeChild(L.firstChild);
    if (near) L.scrollTop = L.scrollHeight;
  }

  function randomCode() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    for (var i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }
  function copyText(text, msg) {
    try { navigator.clipboard.writeText(text).then(function () { say(msg); }, function () { say(text); }); } catch (e) { say(text); }
  }
  function showErr(msg) { el.err.textContent = msg; el.err.hidden = !msg; }

  function openPanel() {
    build();
    el.panel.hidden = false;
    var btn = $("#voiceBtn"); if (btn) btn.setAttribute("aria-expanded", "true");
    if (!S.inCall) { if (!el.name.value) el.name.value = store("gx:nick") || ""; }
    render();
  }
  function closePanel() { if (!built) return; el.panel.hidden = true; var btn = $("#voiceBtn"); if (btn) btn.setAttribute("aria-expanded", "false"); render(); }
  function togglePanel() { build(); if (el.panel.hidden) openPanel(); else closePanel(); }

  function render() {
    if (!built) return;
    var inCall = S.inCall;
    el.setup.hidden = inCall; el.call.hidden = !inCall;
    el.join.disabled = S.joining; el.join.textContent = S.joining ? "در حال اتصال…" : "ورود به تماس";
    var btn = $("#voiceBtn"); if (btn) btn.classList.toggle("on", inCall);
    el.pill.hidden = !(inCall && el.panel.hidden);
    if (!inCall) return;
    el.codeShow.textContent = S.room;
    el.lock.hidden = S.owner !== S.id;
    el.lock.classList.toggle("on", S.locked); el.lock.title = S.locked ? "باز کردن اتاق برای ورود" : "قفل اتاق (کسی نتواند وارد شود)";
    var m = S.members;
    el.list.innerHTML = "";
    m.forEach(function (u, id) {
      var li = h("li", "vm" + (u.muted ? " vm--muted" : "")); li.setAttribute("data-id", id);
      var top = h("div", "vm__top");
      var av = h("span", "vm__av", (u.name || "؟").trim().charAt(0) || "؟"); av.style.setProperty("--h", hue(u.name || ""));
      var nm = h("span", "vm__name", u.name || ""); if (id === S.id) nm.appendChild(h("i", "", " (شما)"));
      top.appendChild(av); top.appendChild(nm);
      if (id === S.owner) top.appendChild(h("span", "vm__tag", "میزبان"));
      if (u.muted) top.insertAdjacentHTML("beforeend", '<span class="vm__off" title="میکروفون بسته است">' + IC.micOff.replace(/width="22" height="22"/, 'width="16" height="16"') + "</span>");
      if (id !== S.id) {
        var vb = h("button", "vm__btn" + (S.lmute[id] ? " on" : "")); vb.type = "button"; vb.setAttribute("data-voltoggle", id); vb.title = "تنظیم صدای " + (u.name || ""); vb.setAttribute("aria-label", "تنظیم صدای " + (u.name || ""));
        vb.innerHTML = S.lmute[id] ? IC.volOff : IC.vol; top.appendChild(vb);
      }
      if (S.owner === S.id && id !== S.id) { var k = h("button", "vm__kick"); k.type = "button"; k.setAttribute("data-kick", id); k.title = "خارج کردن"; k.setAttribute("aria-label", "خارج کردن " + u.name); k.innerHTML = IC.close; top.appendChild(k); }
      li.appendChild(top);
      if (id !== S.id && S.open[id]) {
        var ctl = h("div", "vm__ctl");
        var rg = h("input"); rg.type = "range"; rg.min = "0"; rg.max = "200"; rg.step = "5"; rg.value = String(Math.round((S.vol[id] != null ? S.vol[id] : 1) * 100)); rg.setAttribute("data-vol", id); rg.setAttribute("aria-label", "بلندی صدا");
        var mb = h("button", "vchip" + (S.lmute[id] ? " on" : ""), S.lmute[id] ? "باز کردن صدا" : "بی‌صدا برای من"); mb.type = "button"; mb.setAttribute("data-lmute", id);
        ctl.appendChild(rg); ctl.appendChild(mb); li.appendChild(ctl);
      }
      el.list.appendChild(li);
    });
    el.mic.innerHTML = (S.muted || !S.hasMic ? IC.micOff : IC.mic) + "<span>" + (!S.hasMic ? "فقط شنونده" : S.ptt ? "نگه دار و صحبت کن" : S.muted ? "باز کردن میکروفون" : "بستن میکروفون") + "</span>";
    el.mic.classList.toggle("off", (S.muted && !S.ptt) || !S.hasMic); el.mic.disabled = !S.hasMic;
    el.ptt.classList.toggle("on", S.ptt); el.ptt.setAttribute("aria-pressed", S.ptt ? "true" : "false");
    el.pillMic.innerHTML = S.muted || !S.hasMic ? IC.micOff.replace(/width="22" height="22"/, 'width="18" height="18"') : IC.mic.replace(/width="22" height="22"/, 'width="18" height="18"');
    el.pillMic.classList.toggle("off", (S.muted && !S.ptt) || !S.hasMic); el.pillMic.disabled = !S.hasMic;
    el.list.hidden = S.tab !== "members"; el.chatPane.hidden = S.tab !== "chat"; updateBadges();
    el.pillOpen.innerHTML = "در تماس: <b>" + fa(m.size) + "</b> نفر";
    el.note.hidden = S.hasMic; if (!S.hasMic) el.note.textContent = "میکروفون در دسترس نیست یا اجازه ندادی؛ فقط می‌توانی صدای بقیه را بشنوی.";
  }

  /* حلقه‌ی سبز دور کسی که الان صحبت می‌کند */
  function tickUI() {
    if (!built || !S.inCall) return;
    var now = performance.now(), any = false;
    var items = el.list ? el.list.children : [];
    for (var i = 0; i < items.length; i++) {
      var id = Number(items[i].getAttribute("data-id")), u = S.members.get(id);
      var on = id === S.id ? S.speakingMe : !!(u && u.until > now);
      if (on) any = true;
      items[i].classList.toggle("vm--speak", on);
    }
    el.pillDot.classList.toggle("speak", any);
    S.meter = S.meter * 0.6 + Math.min(1, S.lastLevel * 7) * 0.4; el.meterFill.style.width = Math.round(S.meter * 100) + "%";
    var btn = $("#voiceBtn"); if (btn) btn.classList.toggle("speak", any);
  }

  /* ---------------------------------------------------------------- network */
  function send(o) { if (S.ws && S.ws.readyState === 1) { try { S.ws.send(JSON.stringify(o)); } catch (e) { /* ignore */ } } }

  var ERR_CALL = { rate: "کمی آرام‌تر؛ پیام‌ها پشت‌سرهم نمی‌روند.", link: "ارسال لینک یا آدرس سایت مجاز نیست.", banned: "این پیام پذیرفته نشد." };
  var ERR = {
    room: "کد اتاق باید ۳ تا ۱۰ حرف یا عدد انگلیسی باشد.", name: "این اسم پذیرفته نشد.", locked: "این اتاق قفل است و کسی نمی‌تواند وارد شود.",
    full: "ظرفیت اتاق پر است (حداکثر ۸ نفر).", busy: "تماس صوتی الان شلوغ است؛ کمی بعد دوباره امتحان کن.", disabled: "تماس صوتی فعلاً غیرفعال است.",
  };

  async function join() {
    if (S.joining || S.inCall) return;
    var name = el.name.value.replace(/\s+/g, " ").trim().slice(0, 20) || "مهمان";
    var code = el.code.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (code.length < 3) { showErr("کد اتاق را وارد کن یا «ساخت کد» را بزن."); return; }
    showErr(""); S.joining = true; S.name = name; S.room = code; render();
    store("gx:nick", name);

    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { S.joining = false; showErr("مرورگر شما از تماس صوتی پشتیبانی نمی‌کند."); render(); return; }
    try { S.ctx = new AC({ latencyHint: "interactive" }); } catch (e) { S.ctx = new AC(); }
    try { await S.ctx.resume(); } catch (e) { /* ignore */ }
    S.master = S.ctx.createGain(); S.analyser = S.ctx.createAnalyser(); S.analyser.fftSize = 512;
    S.master.connect(S.analyser); S.analyser.connect(S.ctx.destination);

    S.hasMic = false;
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
        S.hasMic = true;
      } catch (e) { S.stream = null; }
    }

    var proto = location.protocol === "https:" ? "wss:" : "ws:", ws;
    try { ws = new WebSocket(proto + "//" + location.host + "/voice"); } catch (e) { fail("اتصال به سرور برقرار نشد."); return; }
    ws.binaryType = "arraybuffer"; S.ws = ws;
    ws.onopen = function () { ws.send(JSON.stringify({ t: "join", room: code, name: name })); };
    ws.onmessage = onMessage;
    ws.onclose = function () {
      if (S.ws !== ws) return;
      if (S.inCall) { say("اتصال تماس قطع شد"); cleanup(); render(); }
      else if (S.joining) fail("اتصال به سرور برقرار نشد.");
    };
    ws.onerror = function () { /* onclose handles it */ };
  }

  function fail(msg) { cleanup(); showErr(msg); render(); }

  function onMessage(ev) {
    if (typeof ev.data !== "string") {
      var u = new Uint8Array(ev.data);
      if (u.length > 2 && u[0] === 2) { S.recv++; playFrame(u[1], u.subarray(2)); }
      return;
    }
    var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    switch (m.t) {
      case "welcome":
        S.id = m.id; S.owner = m.owner; S.locked = !!m.locked; S.members = new Map();
        (m.members || []).forEach(function (u) { S.members.set(u.id, { name: u.name, muted: !!u.muted, until: 0 }); });
        S.inCall = true; S.joining = false; S.tab = "members"; S.unread = 0; if (window.GxHit) window.GxHit("act:voice");
        el.msgs.innerHTML = ""; (m.chat || []).forEach(addChat); addSys("وارد اتاق " + S.room + " شدی");
        clearInterval(S.pinger); S.pinger = setInterval(function () { send({ t: "ping" }); }, 20000);
        if (S.hasMic) startCapture();
        render();
        break;
      case "joined": S.members.set(m.id, { name: m.name, muted: false, until: 0 }); say(m.name + " وارد تماس شد"); addSys(m.name + " وارد شد"); render(); break;
      case "left": { var u2 = S.members.get(m.id); S.members.delete(m.id); delete S.play[m.id]; if (u2) { say(u2.name + " از تماس رفت"); addSys(u2.name + " از تماس رفت"); } render(); break; }
      case "mute": { var u3 = S.members.get(m.id); if (u3) { u3.muted = !!m.m; render(); } break; }
      case "owner": S.owner = m.id; render(); break;
      case "lock": S.locked = !!m.v; say(S.locked ? "اتاق قفل شد" : "اتاق باز شد"); render(); break;
      case "kicked": say("میزبان تو را از تماس خارج کرد"); cleanup(); render(); break;
      case "error":
        if (S.inCall) say(ERR_CALL[m.reason] || "خطا"); else fail(ERR[m.reason] || "خطا در اتصال تماس");
        break;
      case "chat":
        addChat(m);
        if (m.id !== S.id && !(el.panel && !el.panel.hidden && S.tab === "chat")) { S.unread++; updateBadges(); }
        break;
      default: break;
    }
  }

  /* ---------------------------------------------------------------- capture */
  async function startCapture() {
    var ctx = S.ctx, src = ctx.createMediaStreamSource(S.stream), zero = ctx.createGain();
    zero.gain.value = 0; zero.connect(ctx.destination); S.zero = zero;
    try {
      if (!ctx.audioWorklet) throw new Error("no worklet");
      var url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "text/javascript" }));
      await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      var node = new AudioWorkletNode(ctx, "voice-cap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      node.port.onmessage = function (e) { onFrame(new Uint8Array(e.data.f), e.data.l); };
      src.connect(node); node.connect(zero); S.node = node;
    } catch (e) {                                   // مرورگرهای قدیمی: روی thread اصلی
      var enc = createEncoder(ctx.sampleRate); enc.onFrame = onFrame;
      var proc = ctx.createScriptProcessor(2048, 1, 1);
      proc.onaudioprocess = function (ev) { enc.push(ev.inputBuffer.getChannelData(0)); };
      src.connect(proc); proc.connect(zero); S.proc = proc;
    }
  }

  function onFrame(f, level) {
    if (!S.inCall) return;
    // کف نویز: سریع پایین می‌آید و آهسته بالا می‌رود تا صحبت طولانی آستانه را بالا نبرد
    S.nf = level < S.nf ? S.nf + (level - S.nf) * 0.1 : S.nf + (level - S.nf) * 0.002;
    S.lastLevel = S.muted || (S.ptt && !S.pttHeld) ? 0 : level;
    if (S.ptt) {
      S.speakingMe = S.pttHeld && !S.muted;                     // فشار و صحبت: تا وقتی نگه داشته‌ای، همه‌ی صدا فرستاده می‌شود
    } else {
      var th = Math.min(0.05, Math.max(0.012, S.nf * 3));
      if (level > th && !S.muted) S.hang = 8; else if (S.hang > 0) S.hang--;
      S.speakingMe = S.hang > 0 && !S.muted;
    }
    if (!S.speakingMe || !S.ws || S.ws.readyState !== 1 || S.ws.bufferedAmount > 64 * 1024) return;
    var p = new Uint8Array(f.length + 1); p[0] = 1; p.set(f, 1);
    S.ws.send(p); S.sent++;
  }

  function toggleMute() {
    if (!S.inCall || !S.hasMic) return;
    S.muted = !S.muted;
    if (S.stream) S.stream.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
    if (S.muted) { S.hang = 0; S.speakingMe = false; }
    var me = S.members.get(S.id); if (me) me.muted = S.muted;
    send({ t: "mute", m: S.muted }); render();
  }

  /* ---------------------------------------------------------------- playback */
  function playFrame(id, u8) {
    var ctx = S.ctx; if (!ctx || ctx.state === "closed") return;
    if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) { /* ignore */ } }
    var n = u8.length, buf = ctx.createBuffer(1, n, RATE), ch = buf.getChannelData(0);
    for (var i = 0; i < n; i++) ch[i] = ULAW[u8[i]];
    var st = S.play[id] || (S.play[id] = { next: 0 }), now = ctx.currentTime;
    if (st.next < now + 0.03) st.next = now + 0.12;            // شروع دوباره با بافر ۱۲۰ میلی‌ثانیه
    else if (st.next > now + 0.6) return;                      // خیلی عقب افتاده: برای جبران، این بسته را رد کن
    if (!st.gain) { st.gain = ctx.createGain(); st.gain.connect(S.master); applyGain(id); }
    var src = ctx.createBufferSource(); src.buffer = buf; src.connect(st.gain);
    src.start(st.next); st.next += n / RATE;
    var u = S.members.get(id); if (u) u.until = performance.now() + 350;
  }

  /* ---------------------------------------------------------------- end of call */
  function cleanup() {
    clearInterval(S.pinger); S.pinger = null;
    var ws = S.ws; S.ws = null;
    if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch (e) { /* ignore */ } }
    try { if (S.node) { S.node.port.onmessage = null; S.node.disconnect(); } } catch (e) { /* ignore */ }
    try { if (S.proc) { S.proc.onaudioprocess = null; S.proc.disconnect(); } } catch (e) { /* ignore */ }
    if (S.stream) S.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* ignore */ } });
    var ctx = S.ctx; S.ctx = null; if (ctx) { try { ctx.close(); } catch (e) { /* ignore */ } }
    S.node = null; S.proc = null; S.zero = null; S.stream = null; S.master = null; S.analyser = null;
    S.inCall = false; S.joining = false; S.hasMic = false; S.muted = false; S.speakingMe = false; S.hang = 0;
    S.members = new Map(); S.play = {}; S.id = 0; S.owner = 0; S.locked = false;
    S.pttHeld = false; S.tab = "members"; S.unread = 0; S.vol = {}; S.lmute = {}; S.open = {}; S.lastLevel = 0; S.meter = 0;
    if (built) { el.msgs.innerHTML = ""; updateBadges(); }
  }

  function leave() {
    send({ t: "leave" });
    cleanup(); render();
    if (built && el.panel.hidden === false) { /* stays open on the setup view */ }
  }

  /* ---------------------------------------------------------------- start */
  function init() {
    var btn = $("#voiceBtn");
    if (btn) btn.addEventListener("click", togglePanel);
    window.addEventListener("pagehide", function () { if (S.ws) { try { S.ws.close(); } catch (e) { /* ignore */ } } });
    // لینک دعوت: دامنه/#/voice/CODE
    function fromHash() {
      var m = /^#\/voice\/([A-Za-z0-9]{3,10})/.exec(location.hash);
      if (!m) return;
      openPanel();
      if (!S.inCall) el.code.value = m[1].toUpperCase();
    }
    window.addEventListener("hashchange", fromHash); fromHash();
  }

  window.GxVoice = {
    open: openPanel, close: closePanel, leave: leave, state: S,
    stats: function () {
      var rms = 0;
      if (S.analyser) { var d = new Uint8Array(S.analyser.fftSize); S.analyser.getByteTimeDomainData(d); var s = 0; for (var i = 0; i < d.length; i++) { var v = (d[i] - 128) / 128; s += v * v; } rms = Math.sqrt(s / d.length); }
      return { sent: S.sent, recv: S.recv, rms: rms, inCall: S.inCall, members: S.members.size, hasMic: S.hasMic, ctx: S.ctx ? S.ctx.state : "none" };
    },
  };
  init();
})();
