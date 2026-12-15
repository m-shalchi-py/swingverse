/* چت‌روم ناشناس: به /chat روی همین سرور وصل می‌شود. فقط با اسم مستعار؛ پیام‌ها فقط در حافظه‌ی سرور می‌مانند. */
(function () {
  "use strict";
  var root = document.getElementById("chat");
  if (!root) return;

  var NICK_KEY = "gx:nick";
  var built = false, ws = null, pingTimer = null, retryTimer = null;
  var S = { name: "", joined: false, wanted: false, retry: 0, stop: false, online: 0 };
  var el = {};

  var ERR = {
    name: "اسم باید ۲ تا ۲۰ حرف باشد و لینک یا کلمه‌ی نامناسب نداشته باشد.",
    rate: "کمی آرام‌تر؛ پیام‌ها پشت‌سرهم نمی‌روند.",
    link: "ارسال لینک یا آدرس سایت مجاز نیست.",
    banned: "این پیام پذیرفته نشد.",
    room: "کد اتاق معتبر نیست (۳ تا ۱۰ حرف یا عدد انگلیسی).",
    busy: "چت الان شلوغ است؛ کمی بعد دوباره امتحان کن.",
    disabled: "چت فعلاً غیرفعال است.",
  };

  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ }
    return null;
  }
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fa(n) { try { return Number(n).toLocaleString("fa"); } catch (e) { return String(n); } }
  function hue(name) { var x = 0; for (var i = 0; i < name.length; i++) x = (x * 31 + name.charCodeAt(i)) >>> 0; return x % 360; }
  function say(msg) { if (typeof toast === "function") toast(msg); }
  function gameList() { return (typeof games !== "undefined" ? games : []).filter(function (g) { return g.status === "live" && g.players === "online"; }); }
  function gameTitle(id) { var g = (typeof games !== "undefined" ? games : []).find(function (x) { return x.id === id; }); return g ? g.title : id; }

  var SVG_SEND = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4z"/></svg>';
  var SVG_ROOM = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="12" rx="4"/><path d="M8 13h3M9.5 11.5v3M15.5 12.5h.01M17.5 14.5h.01"/></svg>';

  function build() {
    if (built) return; built = true;
    var card = h("div", "chat__card");
    var head = h("header", "chat__head");
    var t = h("div", "chat__title"); t.appendChild(h("h2", "", "چت‌روم")); t.appendChild(h("p", "muted", "ناشناس با بقیه‌ی بازیکن‌ها گپ بزن و کد اتاق بازی‌ات را به اشتراک بگذار."));
    var side = h("div", "chat__meta");
    el.online = h("span", "chat__online"); el.onlineDot = h("i"); el.onlineText = h("b", "", "۰"); el.online.appendChild(el.onlineDot); el.online.appendChild(el.onlineText); el.online.appendChild(document.createTextNode(" نفر آنلاین"));
    el.rename = h("button", "chat__link", "تغییر نام"); el.rename.type = "button"; el.rename.hidden = true;
    side.appendChild(el.online); side.appendChild(el.rename);
    head.appendChild(t); head.appendChild(side);

    /* فرم ورود با اسم مستعار */
    el.join = h("form", "chat__join");
    var lab = h("label", "", "یک اسم مستعار انتخاب کن"); lab.setAttribute("for", "chatNick");
    el.nick = h("input"); el.nick.id = "chatNick"; el.nick.maxLength = 20; el.nick.autocomplete = "off"; el.nick.placeholder = "مثلاً: خلبان-۱۲"; el.nick.setAttribute("enterkeyhint", "go");
    var go = h("button", "btn btn--primary", "ورود به چت"); go.type = "submit";
    el.joinErr = h("p", "chat__err"); el.joinErr.hidden = true;
    el.join.appendChild(lab); el.join.appendChild(el.nick); el.join.appendChild(go); el.join.appendChild(el.joinErr);

    /* بدنه‌ی چت */
    el.body = h("div", "chat__body"); el.body.hidden = true;
    el.list = h("div", "chat__list"); el.list.setAttribute("role", "log"); el.list.setAttribute("aria-live", "polite"); el.list.setAttribute("aria-label", "پیام‌های چت");
    el.status = h("div", "chat__status"); el.status.hidden = true;
    el.roomBox = h("div", "chat__room"); el.roomBox.hidden = true;
    el.game = h("select"); el.game.setAttribute("aria-label", "بازی");
    el.code = h("input"); el.code.maxLength = 10; el.code.placeholder = "کد اتاق"; el.code.dir = "ltr"; el.code.autocomplete = "off"; el.code.setAttribute("aria-label", "کد اتاق");
    var sendRoom = h("button", "btn btn--primary", "ارسال کد"); sendRoom.type = "button";
    el.roomBox.appendChild(el.game); el.roomBox.appendChild(el.code); el.roomBox.appendChild(sendRoom);
    el.form = h("form", "chat__form");
    el.share = h("button", "chat__icon"); el.share.type = "button"; el.share.title = "اشتراک کد اتاق"; el.share.setAttribute("aria-label", "اشتراک کد اتاق"); el.share.innerHTML = SVG_ROOM;
    el.input = h("input"); el.input.maxLength = 300; el.input.placeholder = "پیام‌ات را بنویس…"; el.input.autocomplete = "off"; el.input.setAttribute("aria-label", "پیام"); el.input.setAttribute("enterkeyhint", "send");
    var sb = h("button", "chat__icon chat__icon--send"); sb.type = "submit"; sb.title = "ارسال"; sb.setAttribute("aria-label", "ارسال"); sb.innerHTML = SVG_SEND;
    el.form.appendChild(el.share); el.form.appendChild(el.input); el.form.appendChild(sb);
    el.body.appendChild(el.list); el.body.appendChild(el.status); el.body.appendChild(el.roomBox); el.body.appendChild(el.form);

    var rules = h("p", "chat__rules muted", "قوانین: مؤدب باش، لینک نفرست و اطلاعات شخصی ننویس. پیام‌ها ذخیره‌ی دائمی ندارند.");
    card.appendChild(head); card.appendChild(el.join); card.appendChild(el.body); card.appendChild(rules);
    root.appendChild(card);

    el.join.addEventListener("submit", function (e) { e.preventDefault(); var n = el.nick.value.replace(/\s+/g, " ").trim(); if (n.length < 2) { showJoinErr(ERR.name); return; } S.name = n; el.joinErr.hidden = true; connect(); showBody(); });
    el.form.addEventListener("submit", function (e) { e.preventDefault(); var v = el.input.value.trim(); if (!v) return; if (send({ t: "msg", text: v })) { el.input.value = ""; } });
    el.share.addEventListener("click", function () { el.roomBox.hidden = !el.roomBox.hidden; if (!el.roomBox.hidden) el.code.focus(); });
    sendRoom.addEventListener("click", function () {
      var code = el.code.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (code.length < 3) { say(ERR.room); return; }
      if (send({ t: "room", game: el.game.value, code: code })) { el.code.value = ""; el.roomBox.hidden = true; }
    });
    el.rename.addEventListener("click", function () { store(NICK_KEY, null); S.stop = true; closeWs(); S.joined = false; S.name = ""; el.body.hidden = true; el.join.hidden = false; el.rename.hidden = true; el.nick.value = ""; el.nick.focus(); });
    el.list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-code]"); if (!b) return;
      var code = b.getAttribute("data-code"), gid = b.getAttribute("data-game");
      if (b.getAttribute("data-do") === "copy") { copy(code); return; }
      copy(code); location.hash = "#/play/" + gid;
    });
  }

  function copy(code) {
    try { navigator.clipboard.writeText(code).then(function () { say("کد کپی شد: " + code); }, function () { say("کد: " + code); }); } catch (e) { say("کد: " + code); }
  }
  function showJoinErr(msg) { el.joinErr.textContent = msg; el.joinErr.hidden = false; }
  function showBody() {
    el.join.hidden = true; el.body.hidden = false; el.rename.hidden = false;
    el.game.innerHTML = "";
    gameList().forEach(function (g) { var o = document.createElement("option"); o.value = g.id; o.textContent = g.title; el.game.appendChild(o); });
    el.share.hidden = !el.game.options.length;
  }
  function setStatus(msg) { if (!msg) { el.status.hidden = true; return; } el.status.textContent = msg; el.status.hidden = false; }
  function setOnline(n) { S.online = n; el.onlineText.textContent = fa(n); }

  function addMsg(m) {
    var mine = m.name === S.name;
    var row = h("div", "msg" + (mine ? " msg--mine" : "") + (m.kind === "room" ? " msg--room" : ""));
    var top = h("div", "msg__top");
    var nm = h("b", "msg__name", m.name); nm.style.setProperty("--h", hue(m.name));
    var tm = h("time", "msg__time", new Date(m.ts).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }));
    top.appendChild(nm); top.appendChild(tm); row.appendChild(top);
    if (m.kind === "room") {
      var box = h("div", "msg__roomcard");
      box.appendChild(h("span", "muted", "کد اتاق بازی " + gameTitle(m.game)));
      var code = h("strong", "msg__code", m.code); code.dir = "ltr"; box.appendChild(code);
      var acts = h("div", "msg__acts");
      var c1 = h("button", "btn btn--soft", "کپی کد"); c1.type = "button"; c1.setAttribute("data-do", "copy"); c1.setAttribute("data-code", m.code); c1.setAttribute("data-game", m.game);
      acts.appendChild(c1);
      if ((typeof games !== "undefined" ? games : []).some(function (g) { return g.id === m.game && g.status === "live"; })) {
        var c2 = h("button", "btn btn--primary", "ورود به بازی"); c2.type = "button"; c2.setAttribute("data-do", "go"); c2.setAttribute("data-code", m.code); c2.setAttribute("data-game", m.game); acts.appendChild(c2);
      }
      box.appendChild(acts); row.appendChild(box);
    } else {
      row.appendChild(h("p", "msg__text", m.text));
    }
    var L = el.list, near = L.scrollHeight - L.scrollTop - L.clientHeight < 120;
    L.appendChild(row);
    while (L.children.length > 200) L.removeChild(L.firstChild);
    if (near || mine) L.scrollTop = L.scrollHeight;
  }

  function send(o) {
    if (!ws || ws.readyState !== 1 || !S.joined) { say("هنوز وصل نشده‌ای؛ چند لحظه صبر کن."); return false; }
    ws.send(JSON.stringify(o)); return true;
  }
  function closeWs() { clearInterval(pingTimer); clearTimeout(retryTimer); if (ws) { try { ws.onclose = null; ws.close(); } catch (e) { /* ignore */ } ws = null; } }

  function connect() {
    if (ws && ws.readyState < 2) return;
    S.stop = false; setStatus("در حال اتصال…");
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    try { ws = new WebSocket(proto + "//" + location.host + "/chat"); } catch (e) { setStatus("چت در این میزبان در دسترس نیست."); return; }
    ws.onopen = function () { S.retry = 0; ws.send(JSON.stringify({ t: "join", name: S.name })); clearInterval(pingTimer); pingTimer = setInterval(function () { try { ws.send('{"t":"ping"}'); } catch (e) { /* ignore */ } }, 25000); };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === "welcome") {
        S.joined = true; S.name = m.name; store(NICK_KEY, m.name); setStatus(""); if (window.GxHit) window.GxHit("act:chat");
        el.list.innerHTML = ""; (m.history || []).forEach(addMsg); setOnline(m.online || 1); el.list.scrollTop = el.list.scrollHeight;
        if (!el.body.hidden) el.input.focus({ preventScroll: true });
      } else if (m.t === "msg") addMsg(m);
      else if (m.t === "online") setOnline(m.n);
      else if (m.t === "error") {
        if (m.reason === "busy" || m.reason === "disabled") { S.stop = true; setStatus(ERR[m.reason]); }
        else if (m.reason === "name" && !S.joined) { store(NICK_KEY, null); el.body.hidden = true; el.join.hidden = false; el.rename.hidden = true; showJoinErr(ERR.name); S.stop = true; }
        else say(ERR[m.reason] || "خطا در ارسال پیام");
      }
    };
    ws.onclose = function () {
      S.joined = false; clearInterval(pingTimer);
      if (!S.wanted || S.stop) { if (S.wanted && !el.status.textContent) setStatus("اتصال برقرار نشد."); return; }
      S.retry++; setStatus("اتصال قطع شد؛ در حال تلاش دوباره…");
      retryTimer = setTimeout(connect, Math.min(1000 * Math.pow(2, S.retry), 15000));
    };
  }

  window.GxChat = {
    open: function () {
      build(); S.wanted = true; S.stop = false;
      var nick = store(NICK_KEY);
      if (S.joined) { return; }
      if (nick) { S.name = nick; showBody(); connect(); }
      else { el.join.hidden = false; el.body.hidden = true; if (!el.nick.value) el.nick.value = "بازیکن-" + fa(Math.floor(1000 + Math.random() * 9000)); }
    },
    close: function () { S.wanted = false; closeWs(); S.joined = false; },
  };
  if (!root.hidden) window.GxChat.open(); // اگر صفحه با #/chat باز شده باشد
})();
