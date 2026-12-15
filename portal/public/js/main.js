// نقطه‌ی ورود سایت: همه‌ی رابط کاربری از games.js و site.config.js ساخته می‌شود.

const $ = (s, r = document) => r.querySelector(s);
const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHover = matchMedia("(hover: hover)").matches;

/* ---- ذخیره‌سازی (با try/catch تا در حالت خصوصی مرورگر خطا ندهد) ----
   رکورد هر بازی: بازی روی همین دامنه بنویسد localStorage.setItem("gx:best:<id>", امتیاز) */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

/* ---- آیکون‌ها ---- */
const ic = p => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I = {
  heart: ic('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  play: ic('<path d="M8 5v14l11-7z"/>'), lock: ic('<rect x="5" y="11" width="14" height="9" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  moon: ic('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>'),
  sun: ic('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
  next: ic('<path d="m15 6-6 6 6 6"/>'), prev: ic('<path d="m9 6 6 6-6 6"/>'), close: ic('<path d="M6 6l12 12M18 6 6 18"/>'),
};
const L = { single: "تک‌نفره", multi: "چندنفره محلی", both: "تک‌نفره و محلی", online: "چندنفره آنلاین", desktop: "دسکتاپ", mobile: "موبایل" };
const st = { q: "", genre: "", players: "", device: "", sort: "new", view: "home", favs: new Set(store.get("gx:favs", [])) };
const byId = id => games.find(g => g.id === id);

/* ---- کاور خودکار از سه رنگ (یا تصویر) ---- */
function cover(g, wide) {
  const [a, b, c] = g.cover.colors, img = (wide && g.cover.banner) || g.cover.image;
  const grad = `radial-gradient(60% 80% at 20% 15%,${a},transparent 62%),radial-gradient(70% 70% at 88% 30%,${b},transparent 62%),radial-gradient(90% 80% at 50% 115%,${c},transparent 60%),#171a25`;
  // کارت‌ها نسخه‌ی کوچک (-cover-sm.webp) را می‌گیرند؛ اگر نبود، عکس اصلی. عکس فقط وقتی نزدیک صفحه برسد دانلود می‌شود (lazyBg).
  const thumb = !wide && img && /-cover\.webp$/.test(img) ? img.replace(/-cover\.webp$/, "-cover-sm.webp") : "";
  const data = img ? ` data-img="${img}"${thumb ? ` data-thumb="${thumb}"` : ""}` : "";
  const art = img ? "" : `<i class="cover__blob cover__blob--1" style="--c:${b}"></i><i class="cover__blob cover__blob--2" style="--c:${a}"></i><div class="cover__mark"><b>${gi(g.genre)}</b></div>`;
  return `<div class="cover"><div class="cover__bg" style="--g:${grad};background:var(--g)"${data}></div>${art}</div>`;
}

/* ---- بارگذاری تنبل تصاویر کاور: فقط وقتی نزدیک صفحه می‌رسند؛ بنرهای بعدیِ بالای صفحه بعد از بالا آمدن سایت ---- */
function loadBg(el) {
  if (el.dataset.loaded || !el.dataset.img) return;
  const slide = el.closest(".slide");
  if (slide && !slide.classList.contains("on") && !slide.dataset.warm) return;   // بنرهای غیرفعال بعداً گرم می‌شوند
  el.dataset.loaded = "1";
  const set = u => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(u); im.onerror = no; im.src = u; });
  (el.dataset.thumb ? set(el.dataset.thumb).catch(() => set(el.dataset.img)) : set(el.dataset.img))
    .then(u => { el.style.background = `url(${u}) center/cover, var(--g)`; }).catch(() => {});
}
const bgIO = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { bgIO.unobserve(e.target); loadBg(e.target); } }), { rootMargin: "600px" }) : null;
function lazyBg() { document.querySelectorAll(".cover__bg[data-img]:not([data-loaded])").forEach(el => (bgIO ? bgIO.observe(el) : loadBg(el))); }
function warmSlide(s) { if (!s) return; s.dataset.warm = "1"; s.querySelectorAll(".cover__bg[data-img]").forEach(loadBg); }
let lazyQueued = false;
new MutationObserver(() => { if (lazyQueued) return; lazyQueued = true; requestAnimationFrame(() => { lazyQueued = false; lazyBg(); }); }).observe(document.body, { childList: true, subtree: true });

/* ---- کارت بازی ---- */
function card(g, i = 0, sz = "") {
  const soon = g.status === "soon", best = store.get("gx:best:" + g.id, null);
  const title = soon ? g.title : `<button class="card__open" data-open="${g.id}">${g.title}</button>`;
  return `<article class="card${soon ? " card--soon" : ""}${sz ? " " + sz : ""}" data-id="${g.id}" style="--a:${g.accent};--i:${i}">
    <div class="card__media">${cover(g)}
      <div class="card__top"><span class="pill">${gi(g.genre)}${g.genre}</span>${newest.includes(g.id) ? '<span class="card__new">جدید</span>' : ""}</div>
      ${soon ? `<div class="card__lock">${I.lock}<span>به‌زودی</span></div>` : `<span class="card__play" aria-hidden="true">${I.play}</span>`}
      ${soon ? "" : `<button class="card__fav" data-fav="${g.id}" aria-pressed="${st.favs.has(g.id)}" aria-label="علاقه‌مندی">${I.heart}</button>`}
      <div class="card__over"><h3>${title}</h3><span class="card__meta">${pi(g)}${L[g.players]}</span><p class="card__desc">${g.shortDesc}</p></div></div>
    <div class="card__body"><div class="chips">${g.tags.slice(0, 2).map(t => `<span class="chip">${t}</span>`).join("")}${g.platforms.map(p => `<span class="chip" title="${L[p]}">${DV[p]}</span>`).join("")}${best !== null ? `<span class="chip chip--best">رکورد ${best}</span>` : ""}</div></div></article>`;
}

/* ---- هیرو: بنر بازی‌های ویژه ---- */
const feat = games.filter(g => g.featured && g.status === "live");
let cur = 0, timer;
function renderHero() {
  const el = $("#hero");
  if (!feat.length) return el.remove();
  const words = t => t.split(" ").map((w, i) => `<span class="w" style="--i:${i}"><span>${w}</span></span>`).join(" "); // فقط بر اساس کلمه، حروف فارسی جدا نمی‌شوند
  el.innerHTML = feat.map((g, i) => `<div class="slide${i ? "" : " on"}" style="--a:${g.accent}"${i ? "" : ' data-warm="1"'}><div class="slide__bg">${cover(g, true)}</div>
    <div class="slide__body">${g.id === "swingverse" ? `<p>سازندهٔ بازی: <a href="https://github.com/earthtojake/swingverse" target="_blank" rel="noopener noreferrer">earthtojake / Thompson Labs LLC</a> · <a href="/games/swingverse-credits.html">مجوزها و منابع</a></p>` : ""}
        <div class="chips">${g.tags.map(t => `<span class="chip">${t}</span>`).join("")}</div>
    <h1>${words(g.title)}</h1><p>${g.shortDesc}</p>
    <div class="slide__cta"><button class="btn btn--primary" data-play="${g.id}">${I.play}شروع بازی</button><button class="btn btn--ghost" data-open="${g.id}">جزئیات</button></div></div></div>`).join("")
    + `<div class="dots">${feat.map((_, i) => `<button class="dot${i ? "" : " on"}" data-dot="${i}" aria-label="بنر ${i + 1}"><i></i></button>`).join("")}</div>`;
  const go = n => {
    cur = (n + feat.length) % feat.length;
    el.querySelectorAll(".slide").forEach((s, i) => s.classList.toggle("on", i === cur));
    el.querySelectorAll(".dot").forEach((d, i) => d.classList.toggle("on", i === cur));
    const sl = el.querySelectorAll(".slide"); warmSlide(sl[cur]); warmSlide(sl[(cur + 1) % sl.length]);   // این بنر و بنر بعدی
  };
  const stop = () => clearInterval(timer);
  const start = () => { stop(); if (!reduce && feat.length > 1) timer = setInterval(() => go(cur + 1), 6500); };
  el.addEventListener("click", e => { const d = e.target.closest("[data-dot]"); if (d) { go(+d.dataset.dot); start(); } });
  ["mouseenter", "focusin"].forEach(ev => el.addEventListener(ev, stop));
  ["mouseleave", "focusout"].forEach(ev => el.addEventListener(ev, start));
  let x0; el.addEventListener("pointerdown", e => x0 = e.clientX);
  el.addEventListener("pointerup", e => { if (x0 != null && Math.abs(e.clientX - x0) > 50) go(cur + (e.clientX < x0 ? 1 : -1)); x0 = null; });
  start();
}

/* ---- ریل‌های افقی (خودکار از games.js) ---- */
const rails = [
  ["تازه‌ها", () => true, (a, b) => b.addedAt.localeCompare(a.addedAt)],
  ["محبوب‌ترین‌ها", g => g.featured], ["تک‌نفره", g => g.players === "single" || g.players === "both"], ["چندنفره محلی", g => g.players === "multi" || g.players === "both"], ["چندنفره آنلاین", g => g.players === "online"],
  ["علاقه‌مندی‌ها", g => st.favs.has(g.id)],
];
function renderRails(again) {
  $("#rails").innerHTML = rails.map(([title, fn, sort]) => {
    let list = games.filter(g => fn(g) && g.status === "live"); if (sort) list = [...list].sort(sort);
    if (!list.length) return "";
    return `<section class="section reveal${again ? " in" : ""}"><div class="section__head"><h2>${railIcon(title)}${title}</h2><div class="arrows"><button class="ibtn" data-rail="1" aria-label="قبلی">${I.prev}</button><button class="ibtn" data-rail="-1" aria-label="بعدی">${I.next}</button></div></div><div class="rail">${list.slice(0, 10).map((g, i) => card(g, i)).join("")}</div></section>`;
  }).join("");
  observe();
}

/* ---- فیلتر، جستجو و شبکه ---- */
function renderFilters() {
  const grp = (key, label, items) => `<div class="fgroup" role="group" aria-label="${label}">${items.map(([v, l]) => `<button class="fchip" data-f="${key}" data-v="${v}" aria-pressed="${st[key] === v}">${chipIcon(key, v)}${l}</button>`).join("")}</div>`;
  const genres = [...new Set(games.map(g => g.genre))];
  $("#filters").innerHTML = grp("genre", "دسته", [["", "همه"], ...genres.map(x => [x, x])])
    + grp("players", "حالت بازی", [["", "همه‌ی حالت‌ها"], ["single", "تک‌نفره"], ["multi", "چندنفره محلی"], ["online", "چندنفره آنلاین"]])
    + grp("device", "دستگاه", [["", "همه‌ی دستگاه‌ها"], ["desktop", "دسکتاپ"], ["mobile", "موبایل"]])
    + `<select class="select" id="sort" aria-label="مرتب‌سازی"><option value="new">جدیدترین</option><option value="title">بر اساس نام</option></select>`;
}
function renderGrid() {
  const q = st.q.trim().toLowerCase();
  const list = games.filter(g => viewPred(g) && (!q || (g.title + g.shortDesc + g.tags.join(" ")).toLowerCase().includes(q))
    && (!st.genre || g.genre === st.genre) && (!st.players || g.players === st.players || g.players === "both")
    && (!st.device || g.platforms.includes(st.device)))
    .sort(st.sort === "title" ? (a, b) => a.title.localeCompare(b.title, "fa") : (a, b) => b.addedAt.localeCompare(a.addedAt));
  $("#grid").innerHTML = list.map((g, i) => card(g, i, list.length >= 5 ? ["card--big", "", "", "card--wide", "", "", ""][i % 7] : "")).join(""); // موزاییک: کارت بزرگ و عریض به‌صورت چرخشی
  $("#empty").hidden = list.length > 0;
}

/* ---- پخش بازی داخل خود سایت (آدرس هر بازی: #/play/شناسه) ---- */
const PLAY = /^#\/play\/([\w-]+)/;
const A = {
  share: ic('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6"/>'),
  reload: ic('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  full: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};
let playing = null, tipTimer;
function launch(id) { location.hash = "#/play/" + id; } // دکمه‌ی عقب مرورگر هم کار می‌کند
function route() {
  const m = location.hash.match(PLAY), g = m && byId(m[1]);
  if (g && g.status === "live") showPlayer(g); else if (location.hash === "#/chat" && st.view !== "chat") setView("chat"); else leavePlayer();
}
function toast(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
}
function showPlayer(g) {
  if (window.GxHit) window.GxHit("game:" + g.id);
  playing = g.id; closeSearch(); clearInterval(tipTimer);
  ["#hero", "#stats", "#rails", "#all", "#chat"].forEach(s => { const el = $(s); if (el) el.hidden = true; }); if (window.GxChat) window.GxChat.close();
  document.querySelectorAll(".side__link").forEach(b => b.classList.remove("on")); const ind = $("#ind"); if (ind) ind.style.opacity = 0;
  const best = store.get("gx:best:" + g.id, null);
  const rel = games.filter(x => x.id !== g.id && x.status === "live").sort((a, b) => (b.genre === g.genre) - (a.genre === g.genre)).slice(0, 8);
  const p = $("#player"); p.hidden = false; p.style.setProperty("--a", g.accent);
  p.innerHTML = `<div class="player__head"><button class="btn btn--soft" data-back>${I.prev}بازگشت</button>
      <div class="crumbs"><button data-view="home">خانه</button><span>/</span><button data-view="genre:${g.genre}">${g.genre}</button><span>/</span><b>${g.title}</b></div></div>
    <div class="stage">
      <div class="frame${g.orientation === "portrait" ? " frame--portrait" : ""}" id="frame">
        <div class="frame__loading" id="floading">${cover(g, true)}<div class="frame__in"><div class="loader__mark"></div><h2>${g.title}</h2><p id="ftip">${site.tips[0]}</p><div class="loader__bar"><i></i></div></div></div>
        <iframe id="gframe" title="${g.title}" allow="fullscreen; gamepad; autoplay; accelerometer; gyroscope; clipboard-write" allowfullscreen></iframe>
      </div>
      <div class="toolbar">
        <div class="toolbar__who"><h1>${g.title}</h1><span class="muted">${gi(g.genre)}${g.genre} · ${L[g.players]}</span></div>
        <div class="toolbar__acts">
          
          <button class="act" data-act="like" aria-pressed="${st.favs.has(g.id)}">${I.heart}<span>پسندیدم</span></button>
          <button class="act" data-act="share">${A.share}<span>اشتراک‌گذاری</span></button>
          <button class="act" data-act="reload">${A.reload}<span>شروع دوباره</span></button>
          <button class="act act--primary" data-act="full">${A.full}<span>تمام‌صفحه</span></button>
        </div></div></div>
    <div class="pinfo"><section><h2>درباره‌ی بازی</h2><p>${g.longDesc || g.shortDesc}</p>
        <div class="chips">${g.tags.map(t => `<span class="chip">${t}</span>`).join("")}${g.platforms.map(x => `<span class="chip">${DV[x]}${L[x]}</span>`).join("")}</div></section>
      <aside><h3>راهنمای کنترل‌ها</h3>${g.controls.length ? `<ul class="controls">${g.controls.map(c => `<li><span>${c.keys.map(k => `<kbd>${k}</kbd>`).join("")}</span>${c.label}</li>`).join("")}</ul>` : `<p>برای این بازی راهنمایی ثبت نشده.</p>`}
        <p class="muted">رکورد: ${best ?? "هنوز ثبت نشده"}</p></aside></div>
    ${rel.length ? `<section class="related"><div class="section__head"><h2>${P.star}بازی‌های دیگر</h2></div><div class="rail">${rel.map((x, i) => card(x, i)).join("")}</div></section>` : ""}`;
  const f = $("#gframe"), done = () => { $("#floading")?.classList.add("done"); try { f.focus(); } catch {} };
  f.addEventListener("load", done); setTimeout(done, 15000);
  f.src = g.path;
  let n = 0; tipTimer = setInterval(() => { const t = $("#ftip"); if (t) t.textContent = site.tips[++n % site.tips.length]; }, 1800);
  document.title = `${g.title} | ${site.name}`;
  const pg = $("#page"); pg.classList.remove("page-in"); void pg.offsetWidth; pg.classList.add("page-in"); scrollTo({ top: 0, behavior: "auto" });
}
function leavePlayer() {
  const p = $("#player"); if (p.hidden) return;
  playing = null; clearInterval(tipTimer);
  p.hidden = true; p.innerHTML = ""; // خالی‌شدن iframe بازی را کاملاً متوقف می‌کند
  document.title = `${site.name} | ${site.tagline}`;
  if (document.fullscreenElement) document.exitFullscreen?.();
  applyView();
  document.querySelectorAll(".side__link").forEach(b => b.classList.toggle("on", b.dataset.view === st.view)); moveInd();
}
function toggleFull(g) {
  const f = $("#frame"); if (!f) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (f.classList.contains("pseudo-full")) { f.classList.remove("pseudo-full"); return; }
  const req = f.requestFullscreen || f.webkitRequestFullscreen;
  if (!req) { f.classList.add("pseudo-full"); return; } // مرورگرهایی مثل iOS Safari: تمام‌صفحه‌ی ساختگی
  Promise.resolve(req.call(f)).then(() => { if (g.orientation === "landscape") screen.orientation?.lock?.("landscape")?.catch?.(() => {}); }).catch(() => f.classList.add("pseudo-full"));
}
async function share(g) {
  const url = location.href.split("#")[0] + "#/play/" + g.id;
  try { if (navigator.share) { await navigator.share({ title: g.title, text: g.shortDesc, url }); return; } } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(url); toast("لینک بازی کپی شد"); } catch { prompt("لینک بازی:", url); }
}
function doAct(a) {
  const g = byId(playing); if (!g) return;
  if (a === "like") { toggleFav(g.id); const on = st.favs.has(g.id); $('[data-act="like"]')?.setAttribute("aria-pressed", on); toast(on ? "به علاقه‌مندی‌ها اضافه شد" : "از علاقه‌مندی‌ها برداشته شد"); }
  else if (a === "share") share(g);
  else if (a === "reload") { const f = $("#gframe"); $("#floading").classList.remove("done"); f.src = "about:blank"; setTimeout(() => { f.src = g.path; }, 60); }
  else if (a === "full") toggleFull(g);
}

/* ---- علاقه‌مندی ---- */
function toggleFav(id) {
  st.favs.has(id) ? st.favs.delete(id) : st.favs.add(id);
  store.set("gx:favs", [...st.favs]);
  document.querySelectorAll(`[data-fav="${id}"]`).forEach(b => b.setAttribute("aria-pressed", st.favs.has(id)));
  renderRails(true); renderSide();
}

/* ---- رویدادها (یک شنونده برای کل صفحه) ---- */
document.addEventListener("click", e => {
  const t = e.target, hit = s => t.closest(s);
  if (!t.closest("#searchForm")) closeSearch();
  if (hit("[data-fav]")) return toggleFav(hit("[data-fav]").dataset.fav);
  if (hit("[data-play]")) return launch(hit("[data-play]").dataset.play);
  if (hit("[data-open]")) return launch(hit("[data-open]").dataset.open);
  if (hit("[data-back]")) { location.hash = ""; return; }
  const act = hit("[data-act]"); if (act) return doAct(act.dataset.act);
  const si = hit("[data-sid]"); if (si) return openResult(si.dataset.sid);
  if (hit("[data-sall]")) return showResults();
  if (hit("[data-rail]")) { const b = hit("[data-rail]"); return b.closest(".section").querySelector(".rail").scrollBy({ left: -600 * b.dataset.rail * -1, behavior: "smooth" }); }
  const vw = hit("[data-view]"); if (vw) return setView(vw.dataset.view);
  const f = hit("[data-f]");
  if (f) {
    st[f.dataset.f] = st[f.dataset.f] === f.dataset.v ? "" : f.dataset.v;
    document.querySelectorAll(`[data-f="${f.dataset.f}"]`).forEach(c => c.setAttribute("aria-pressed", c.dataset.v === st[f.dataset.f]));
    return renderGrid();
  }
  const c = hit(".card:not(.card--soon)"); if (c) launch(c.dataset.id);
});
document.addEventListener("change", e => { if (e.target.id === "sort") { st.sort = e.target.value; renderGrid(); } });
/* ---- جستجو: کشوی نتایج زیر نوار جستجو، Enter یا دکمه‌ی ذره‌بین = رفتن به نتایج ---- */
const sf = $("#searchForm"), sq = $("#q"), sd = $("#sdrop"); let sIdx = -1;
const norm = s => s.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").trim(); // «ی» و «ک» عربی و فارسی یکی حساب شوند
const found = q => { const n = norm(q); return n ? games.filter(g => norm([g.title, g.shortDesc, g.genre, ...g.tags].join(" ")).includes(n)) : []; };
function renderSdrop() {
  const all = found(sq.value); sIdx = -1;
  if (!sq.value.trim()) return closeSearch();
  sd.innerHTML = all.length ? all.slice(0, 6).map(g => `<button type="button" class="sitem" role="option" data-sid="${g.id}"><span class="sitem__cov">${cover(g)}</span><span class="sitem__t"><b>${g.title}</b><small>${gi(g.genre)}${g.genre} · ${L[g.players]}</small></span>${g.status === "soon" ? "<em>به‌زودی</em>" : ""}</button>`).join("")
    + `<button type="button" class="sall" data-sall>مشاهده‌ی همه‌ی ${all.length} نتیجه</button>` : `<p class="sempty">بازی‌ای پیدا نشد</p>`;
  sd.hidden = false;
}
function closeSearch() { sd.hidden = true; sIdx = -1; }
function openResult(id) { const g = byId(id); if (g.status === "live") { closeSearch(); sq.blur(); launch(id); } else toast("این بازی به‌زودی اضافه می‌شود"); }
function showResults() {
  closeSearch(); sq.blur();
  if (!$("#player").hidden) setView(st.view);
  updateTitle(); renderGrid();
  setTimeout(() => $("#all").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }), 80);
}
const baseTitle = () => st.view === "home" ? "همه‌ی بازی‌ها" : $(`.side__link[data-view="${st.view}"] span:not(.gi)`)?.textContent || "بازی‌ها";
function updateTitle() { $("#allTitle").textContent = st.q.trim() ? `نتایج جستجو برای «${st.q.trim()}»` : baseTitle(); }
sq.addEventListener("input", () => { st.q = sq.value; updateTitle(); renderGrid(); renderSdrop(); });
sq.addEventListener("focus", () => { if (sq.value.trim()) renderSdrop(); });
sq.addEventListener("keydown", e => {
  const items = [...sd.querySelectorAll(".sitem")];
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) {
    e.preventDefault(); if (sd.hidden) renderSdrop();
    sIdx = e.key === "ArrowDown" ? (sIdx + 1) % items.length : (sIdx <= 0 ? items.length - 1 : sIdx - 1);
    items.forEach((el, i) => { el.classList.toggle("on", i === sIdx); el.setAttribute("aria-selected", i === sIdx); }); items[sIdx].scrollIntoView({ block: "nearest" });
  }
});
sf.addEventListener("submit", e => { e.preventDefault(); const it = sd.querySelectorAll(".sitem")[sIdx]; if (it) it.click(); else showResults(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeSearch(); $("#frame")?.classList.remove("pseudo-full"); } });

/* ---- افکت کارت: نور دنبال‌کننده‌ی ماوس و کج‌شدن ملایم (فقط دسکتاپ) ---- */
if (canHover && !reduce) {
  document.addEventListener("pointermove", e => {
    const c = e.target.closest?.(".card:not(.card--soon)"); if (!c) return;
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    c.style.setProperty("--mx", x * 100 + "%"); c.style.setProperty("--my", y * 100 + "%");
    c.style.setProperty("--rx", (.5 - y) * 10 + "deg"); c.style.setProperty("--ry", (x - .5) * 10 + "deg");
  });
  document.addEventListener("pointerout", e => {
    const c = e.target.closest?.(".card");
    if (c && !c.contains(e.relatedTarget)) { c.style.removeProperty("--rx"); c.style.removeProperty("--ry"); }
  });
}

/* ---- ظاهر شدن بخش‌ها هنگام اسکرول ---- */
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .01, rootMargin: "0px 0px 15% 0px" });
function observe() { document.querySelectorAll(".reveal:not(.in)").forEach(el => io.observe(el)); }

/* ---- آیکون ژانرها، دستگاه‌ها و آیکون‌های شناور پس‌زمینه ---- */
const GI = { // هر ژانر یک آیکون؛ ژانر جدید بدون آیکون، آیکون پیش‌فرض (def) می‌گیرد
  "اکشن": '<circle cx="12" cy="12" r="7"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
  "پازل": '<path d="M10 4a2 2 0 1 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 1 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 1 0 0-4H5V7a1 1 0 0 1 1-1h4z"/>',
  "مسابقه": '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  "کودک": '<circle cx="12" cy="12" r="8"/><path d="M8.5 14a4 4 0 0 0 7 0M9 10v.01M15 10v.01"/>',
  "آرکید": '<circle cx="12" cy="6" r="2.5"/><path d="M12 8.5V14"/><rect x="5" y="14" width="14" height="6" rx="3"/><path d="M9 17h.01M15 17h.01"/>',
  "استراتژی": '<path d="M5 20h14M7 20v-8h10v8M6 12V7h2v2h2V7h4v2h2V7h2v5"/>',
  def: '<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4M15.5 12.5h.01M18 14.5h.01"/>',
  star: '<path d="m12 4 2.3 4.9 5.3.7-3.9 3.7 1 5.3L12 16l-4.7 2.6 1-5.3L4.4 9.6l5.3-.7z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h.01M15 9h.01M9 15h.01M15 15h.01M12 12h.01"/>',
};
GI["اجتماعی"] = '<path d="M5 6h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-7l-4 3v-3H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>';
GI["کارتی"] = '<rect x="6" y="3.5" width="12" height="17" rx="2.5"/><path d="M12 8.5l2 3.5-2 3.5-2-3.5z"/>';
GI["شانسی"] = GI.dice;
GI.globe = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>';
const WEB = ic(GI.globe);
const cnt = f => games.filter(f).length;
const gi = n => ic(GI[n] || GI.def);
const pi = g => g.players === "online" ? WEB : g.players === "multi" || g.players === "both" ? P.two : P.one;
const DV = { desktop: ic('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'), mobile: ic('<rect x="7" y="3" width="10" height="18" rx="3"/><path d="M11 18h2"/>') };
const ALL = ic('<rect x="4" y="4" width="6" height="6" rx="2"/><rect x="14" y="4" width="6" height="6" rx="2"/><rect x="4" y="14" width="6" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/>');
const chipIcon = (k, v) => k === "genre" ? (v ? gi(v) : ALL) : k === "players" ? (v === "single" ? P.one : v === "multi" ? P.two : v === "online" ? WEB : ALL) : (v ? DV[v] : ALL);
const railIcon = t => ({ "چندنفره آنلاین": WEB, "تازه‌ها": P.new, "محبوب‌ترین‌ها": P.star, "تک‌نفره": P.one, "چندنفره محلی": P.two, "علاقه‌مندی‌ها": I.heart })[t] || "";
$(".bg").insertAdjacentHTML("beforeend", [ // آیکون‌های بازی که آرام در پس‌زمینه شناورند
  ["آرکید", "4%", "12%", 96, "21s", "#6D7CFF"], ["پازل", "88%", "18%", 72, "17s", "#2BB6A3"], ["مسابقه", "10%", "44%", 64, "24s", "#E0A24A"],
  ["اکشن", "82%", "50%", 108, "19s", "#FF6B81"], ["کودک", "5%", "76%", 84, "26s", "#2BB6A3"], ["استراتژی", "91%", "82%", 78, "22s", "#6D7CFF"],
  ["def", "46%", "88%", 90, "28s", "#E0A24A"], ["star", "60%", "8%", 58, "23s", "#FF6B81"], ["dice", "26%", "62%", 66, "25s", "#6D7CFF"],
].map(([n, x, y, s, d, c]) => `<span class="bgi" style="--x:${x};--y:${y};--s:${s}px;--d:${d};--c:${c}">${ic(GI[n])}</span>`).join(""));

/* ---- صفحه‌ها و منوی کناری ---- */
const newest = games.filter(g => g.status === "live").sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 2).map(g => g.id);
const viewPred = g => { // هر «صفحه» فقط یک شرط ساده روی لیست بازی‌هاست
  if (st.q.trim()) return true; // جستجو در همه‌ی بازی‌هاست، نه فقط صفحه‌ی فعلی
  const v = st.view;
  if (v === "new") return g.status === "live";
  if (v === "popular") return g.featured;
  if (v === "favs") return st.favs.has(g.id);
  if (v === "online") return g.players === "online";
  if (v.startsWith("genre:")) return g.genre === v.slice(6);
  if (v === "single") return g.players === "single" || g.players === "both";
  if (v === "multi") return g.players === "multi" || g.players === "both";
  return true;
};
const P = {
  home: ic('<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'),
  new: ic('<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>'),
  star: ic('<path d="m12 4 2.3 4.9 5.3.7-3.9 3.7 1 5.3L12 16l-4.7 2.6 1-5.3L4.4 9.6l5.3-.7z"/>'),
  one: ic('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  chat: ic('<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.2A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4"/>'),
  two: ic('<circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.4"/><path d="M3 19a6 6 0 0 1 12 0M15 19a4.5 4.5 0 0 1 6 0"/>'),
};
function renderSide() {
  const item = (v, label, icon, n) => `<button class="side__link${st.view === v && !playing ? " on" : ""}" data-view="${v}" title="${label}">${icon}<span>${label}</span>${n ? `<small>${n}</small>` : ""}</button>`;
  const genres = [...new Set(games.map(g => g.genre))];
  $("#sideNav").innerHTML = `<i class="side__ind" id="ind"></i>` + item("home", "خانه", P.home) + item("new", "تازه‌ها", P.new) + item("popular", "محبوب‌ترین‌ها", P.star)
    + item("favs", "علاقه‌مندی‌ها", I.heart, st.favs.size) + `<div class="side__title">دسته‌بندی‌ها</div>`
    + genres.map(x => item("genre:" + x, x, `<span class="gi" style="--c:${games.find(g => g.genre === x).accent}">${gi(x)}</span>`, games.filter(g => g.genre === x).length)).join("")
    + item("single", "تک‌نفره", P.one, cnt(g => g.players === "single" || g.players === "both")) + item("multi", "چندنفره محلی", P.two, cnt(g => g.players === "multi" || g.players === "both")) + item("online", "چندنفره آنلاین", WEB, cnt(g => g.players === "online"))
    + `<div class="side__title side__title--c">جامعه</div>` + item("chat", "چت‌روم", P.chat);
  moveInd();
}
function moveInd() { // نشانگر لغزنده‌ی صفحه‌ی فعال
  const a = $(".side__link.on"), i = $("#ind"); if (!a || !i) return;
  i.style.opacity = 1; i.style.height = a.offsetHeight + "px"; i.style.transform = `translateY(${a.offsetTop}px)`;
}
function applyView() {
  const home = st.view === "home", chat = st.view === "chat";
  ["#hero", "#stats", "#rails"].forEach(s => { const el = $(s); if (el) el.hidden = !home; });
  $("#all").hidden = chat; const c = $("#chat"); if (c) c.hidden = !chat;
  const cb = $("#chatBtn"); if (cb) cb.classList.toggle("on", chat);
  if (window.GxChat) { if (chat) window.GxChat.open(); else window.GxChat.close(); }
}
function setView(v) {
  if (window.GxHit) window.GxHit("view:" + v);
  if (!$("#player").hidden) { try { history.pushState(null, "", location.pathname + location.search); } catch { location.hash = ""; } leavePlayer(); }
  st.view = v; st.genre = st.players = st.device = ""; renderFilters(); applyView();
  document.querySelectorAll(".side__link").forEach(b => b.classList.toggle("on", b.dataset.view === v)); moveInd();
  updateTitle();
  $("#empty").textContent = v === "favs" ? "هنوز بازی‌ای را علاقه‌مند نکرده‌ای. روی قلب کارت بازی بزن." : "بازی‌ای پیدا نشد. جستجو یا فیلترها را تغییر بده.";
  renderGrid();
  const p = $("#page"); p.classList.remove("page-in"); void p.offsetWidth; p.classList.add("page-in");
  scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }); $("#app").classList.remove("side-open");
}
const app = $("#app");
if (!store.get("gx:pin", false)) app.classList.add("mini"); // پیش‌فرض: منوی آیکونی که با هاور باز می‌شود
$("#menu").addEventListener("click", () => {
  if (innerWidth >= 900) { app.classList.toggle("mini"); store.set("gx:pin", !app.classList.contains("mini")); setTimeout(moveInd, 360); }
  else app.classList.toggle("side-open");
});
$("#scrim").addEventListener("click", () => app.classList.remove("side-open"));

/* ---- آمار با شمارنده‌ی انیمیشنی ---- */
const cio = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return; cio.unobserve(e.target);
  const n = +e.target.dataset.n, t0 = performance.now(), fmt = x => x.toLocaleString("fa-IR");
  if (reduce) { e.target.textContent = fmt(n); return; }
  const tick = t => { const p = Math.min((t - t0) / 900, 1); e.target.textContent = fmt(Math.round(n * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}));
function renderStats() {
  const live = games.filter(g => g.status === "live");
  const items = [[live.length, "بازی قابل‌اجرا"], [new Set(games.map(g => g.genre)).size, "دسته‌بندی"], [live.filter(g => g.players !== "single").length, "بازی چندنفره"], [games.length - live.length, "بازی در راه"]];
  $("#stats").innerHTML = items.map(([n, l]) => `<div class="stat"><b data-n="${n}">۰</b><span>${l}</span></div>`).join("");
  $("#stats").querySelectorAll("b").forEach(b => cio.observe(b));
}

/* ---- افکت‌های پس‌زمینه و تعامل ---- */
addEventListener("scroll", () => { const h = root; $("#prog").style.transform = `scaleX(${h.scrollTop / ((h.scrollHeight - h.clientHeight) || 1)})`; }, { passive: true });
document.addEventListener("click", e => { // موج روی دکمه‌ها
  const b = e.target.closest(".btn"); if (!b || reduce) return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), s = document.createElement("i");
  s.className = "ripple"; s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(s); setTimeout(() => s.remove(), 600);
});
if (canHover && !reduce) {
  const spot = $("#spot"); let raf = 0;
  document.addEventListener("pointermove", e => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; spot.style.setProperty("--sx", e.clientX / innerWidth * 100 + "%"); spot.style.setProperty("--sy", e.clientY / innerHeight * 100 + "%"); });
    const h = $("#hero"); if (!h || h.hidden) return;
    const r = h.getBoundingClientRect();
    if (e.clientY > r.top && e.clientY < r.bottom) { h.style.setProperty("--px", ((e.clientX - r.left) / r.width - .5) * 2); h.style.setProperty("--py", ((e.clientY - r.top) / r.height - .5) * 2); }
    const b = e.target.closest?.(".slide .btn--primary"); // دکمه‌ی آهنربایی
    if (b) { const q = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - q.left - q.width / 2) * .2}px,${(e.clientY - q.top - q.height / 2) * .3}px)`; }
  });
  document.addEventListener("pointerout", e => { const b = e.target.closest?.(".slide .btn--primary"); if (b && !b.contains(e.relatedTarget)) b.style.transform = ""; });
}

/* ---- راه‌اندازی ---- */
root.style.setProperty("--accent", site.accent);
document.title = `${site.name} | ${site.tagline}`;
$("#logoName").textContent = site.name; { const t = $("#logoNameTop"), l = $("#loaderName"); if (t) t.textContent = site.name; if (l) l.textContent = site.name; }
$("#footer").textContent = site.footer;
const setTheme = t => { root.dataset.theme = t; store.set("gx:theme", t); $("#theme").innerHTML = t === "dark" ? I.sun : I.moon; };
setTheme(store.get("gx:theme", site.theme));
$("#theme").addEventListener("click", () => setTheme(root.dataset.theme === "dark" ? "light" : "dark"));
renderHero(); renderStats(); renderRails(); renderFilters(); renderGrid(); renderSide(); observe();
addEventListener("hashchange", route); route();
const hideLoader = () => $("#loader").classList.add("done");
const ready = () => { moveInd(); hideLoader(); }; // پیش‌لودر فقط تا آماده‌شدن فونت (حداکثر ۱٫۵ ثانیه) می‌ماند
(document.fonts?.ready || Promise.resolve()).then(() => setTimeout(ready, reduce ? 0 : 150)); setTimeout(ready, 900);
lazyBg();
addEventListener("load", () => setTimeout(() => { const sl = document.querySelectorAll("#hero .slide"); sl.forEach((s, i) => setTimeout(() => warmSlide(s), i * 700)); }, 1200));   // بنرهای بعدی آرام و پشت‌سرهم
// دکمه‌ی چت‌روم در هدر
const chatBtn = $("#chatBtn");
if (chatBtn) chatBtn.addEventListener("click", () => {
  const inGame = !$("#player").hidden;
  if (!inGame && st.view === "chat") return;
  if (inGame && !confirm("با رفتن به چت‌روم، بازی فعلی بسته می‌شود. ادامه می‌دهی؟")) return;
  setView("chat");
});
if (window.GxHit) window.GxHit("view:" + st.view);   // بازدید اولیه
