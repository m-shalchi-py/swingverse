/* حضور زنده و تنظیمات: تعداد آنلاین‌ها + روشن/خاموش بودن چت و تماس (از پنل مدیریت) + ثبت بازدید بخش‌ها.
   هیچ اطلاعات شخصی ذخیره نمی‌شود؛ فقط یک شناسه‌ی تصادفی و ناشناس (کوکی gx_vid) برای شمردن بازدیدکننده‌ی یکتا. */
(function () {
  "use strict";
  var root = document.documentElement, pill = document.getElementById("onlinePill"), num = document.getElementById("onlineN");
  function fa(n) { try { return Number(n).toLocaleString("fa"); } catch (e) { return String(n); } }

  function apply(c) {
    if (!c) return;
    root.classList.toggle("no-chat", c.chat === false);
    root.classList.toggle("no-voice", c.voice === false);
    root.classList.toggle("no-online", c.online === false);
    if (pill) {
      if (c.online !== false && typeof c.n === "number") { num.textContent = fa(Math.max(1, c.n)); pill.hidden = false; }
      else pill.hidden = true;
    }
    window.GxLive.cfg = c;
    if (c.voice === false && window.GxVoice) { try { window.GxVoice.leave(); window.GxVoice.close(); } catch (e) { /* ignore */ } }
  }

  window.GxLive = { cfg: null };
  window.GxHit = function (k) {                      // ثبت بازدید یک بخش: GxHit("view:home") یا GxHit("game:<id>")
    try {
      var b = JSON.stringify({ k: k });
      if (navigator.sendBeacon) navigator.sendBeacon("/api/hit", new Blob([b], { type: "text/plain" }));
      else fetch("/api/hit", { method: "POST", body: b, keepalive: true });
    } catch (e) { /* ignore */ }
  };

  try { fetch("/api/config", { cache: "no-store" }).then(function (r) { return r.json(); }).then(apply).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }

  var ws = null, retry = 0;
  function open() {
    if (location.protocol === "file:") return;
    try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/live"); } catch (e) { return; }
    ws.onopen = function () { retry = 0; };
    ws.onmessage = function (ev) { try { var m = JSON.parse(ev.data); if (m.t === "cfg") apply(m); } catch (e) { /* ignore */ } };
    ws.onclose = function () { ws = null; retry++; setTimeout(open, Math.min(30000, 2000 * Math.pow(2, Math.min(retry, 4)))); };
  }
  open();
})();
