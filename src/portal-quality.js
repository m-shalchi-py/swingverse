// Runs before the game module on the portal build; no scene or game code is
// requested until the player chooses a graphics profile.
(() => {
  const key = 'barkhat-swingverse-profile'
  const profiles = [
    ['auto', 'خودکار', 'کیفیت اصلی بازی؛ هنگام اجرا با سرعت دستگاه تنظیم می‌شود.'],
    ['high', 'با کیفیت', 'کیفیت بالای اصلی بازی؛ مناسب دستگاه‌های قوی.'],
    ['low', 'کم', 'تنظیم کمِ اصلی بازی.'],
    ['lite', 'سبک', 'وضوح و جزئیات کمتر برای سیستم‌های ضعیف.'],
    ['ultra', 'فوق سبک', 'کمترین فشار گرافیکی برای سیستم‌های خیلی ضعیف.']
  ]
  const memory = Number(navigator.deviceMemory) || 0
  const cores = Number(navigator.hardwareConcurrency) || 0
  // Hints, not a benchmark: many browsers do not expose RAM or reliable GPU info.
  const recommendation = (memory && memory <= 2) || (cores && cores <= 2) ? 'ultra' :
    (memory && memory <= 4) || (cores && cores <= 4) ? 'lite' : 'auto'
  let saved
  try { saved = localStorage.getItem(key) } catch { /* private browsing */ }
  const selected = profiles.some(([id]) => id === saved) ? saved : recommendation
  const overlay = document.createElement('section')
  overlay.id = 'portal-quality'
  overlay.setAttribute('dir','rtl')
  overlay.setAttribute('lang','fa')
  overlay.setAttribute('aria-labelledby','portal-quality-title')
  overlay.innerHTML = `<div class="pq-card"><p class="pq-kicker">SWINGVERSE · برخط بازی</p>
    <h1 id="portal-quality-title">با چه کیفیتی بازی کنیم؟</h1>
    <p class="pq-intro">پیش از بارگذاری بازی، متناسب با دستگاهت یک حالت انتخاب کن.</p>
    <form id="pq-form"><fieldset><legend>کیفیت گرافیک</legend><div class="pq-options">${profiles.map(([id,title,desc]) =>
      `<label class="pq-option"><input type="radio" name="profile" value="${id}" ${id===selected?'checked':''}><span class="pq-copy"><strong>${title}</strong>${id===recommendation?'<b class="pq-badge">پیشنهادی برای دستگاه شما</b>':''}<small>${desc}</small></span></label>`).join('')}</div></fieldset>
    <button type="submit">شروع بازی <span aria-hidden="true">←</span></button></form>
    <p class="pq-foot">پیشنهاد تقریبی است؛ اگر بازی کند بود، صفحه را دوباره باز کن و حالت سبک‌تر را انتخاب کن. بازی به WebGL 2 نیاز دارد.</p></div>`
  const style = document.createElement('style')
  style.textContent = `@font-face{font-family:BarkhatVazir;src:url('/fonts/vazirmatn.woff2') format('woff2');font-style:normal;font-weight:100 900;font-display:swap}
  #portal-quality{position:fixed;inset:0;z-index:9999;overflow:auto;display:grid;place-items:center;padding:20px;background:linear-gradient(120deg,#18152fe8,#42273dbd),url('./share.jpg') center/cover no-repeat;color:#291e30;font-family:BarkhatVazir,system-ui,Tahoma,sans-serif;box-sizing:border-box}
  #portal-quality *{box-sizing:border-box}#portal-quality .pq-card{width:min(100%,680px);background:#fff1dbeF;border:2px solid #271d32;border-radius:6px;padding:clamp(20px,4vw,36px);box-shadow:5px 7px 0 #ed775e,10px 14px 0 #1b162b88;transform:rotate(-.3deg)}
  #portal-quality .pq-kicker{color:#b84e4a;font-size:12px;font-weight:800;letter-spacing:.05em;direction:ltr;text-align:right}#portal-quality h1{font-size:clamp(23px,4vw,32px);line-height:1.5;margin:4px 0;color:#211a31}#portal-quality p{line-height:1.9}#portal-quality .pq-intro,#portal-quality .pq-foot{color:#5e4a53;font-size:13px}#portal-quality fieldset{border:0;margin:18px 0;padding:0}#portal-quality legend{font-weight:800;margin-bottom:10px}#portal-quality .pq-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
  #portal-quality .pq-option{cursor:pointer;display:flex;align-items:flex-start;gap:10px;background:#fff9eccc;border:1px solid #6c4a4a70;border-radius:6px;padding:12px;transition:border-color .15s,background .15s}#portal-quality .pq-option:has(input:checked){border:2px solid #d55c4c;background:#ffd9b7;padding:11px}#portal-quality input{accent-color:#c75146;margin-top:5px;flex:none}#portal-quality .pq-copy{display:block;min-width:0}#portal-quality strong{font-size:15px}#portal-quality small{display:block;color:#64515a;line-height:1.8;font-size:12px;margin-top:4px}#portal-quality .pq-badge{display:inline-block;margin-right:6px;color:#a23935;font-size:10px}#portal-quality button{width:100%;border:0;border-radius:5px;padding:13px;background:#2b2036;color:#ffe9ca;font:800 16px BarkhatVazir,system-ui,sans-serif;cursor:pointer;box-shadow:3px 3px #ec765e}#portal-quality button:hover{background:#4a3044}#portal-quality :focus-visible{outline:3px solid #b73f39;outline-offset:3px}@media(max-width:480px){#portal-quality{padding:12px}#portal-quality .pq-options{grid-template-columns:1fr}#portal-quality .pq-card{margin:auto;padding:20px;transform:none}}`
  document.head.append(style)
  document.body.append(overlay)
  document.getElementById('pq-form').addEventListener('submit', event => {
    event.preventDefault()
    const choice = new FormData(event.currentTarget).get('profile')
    if (!profiles.some(([id]) => id === choice)) return
    try { localStorage.setItem(key,choice) } catch { /* optional */ }
    const url = new URL(location.href)
    url.searchParams.set('quality',choice)
    history.replaceState(history.state,'',url)
    overlay.remove()
    style.remove()
    const game = document.createElement('script')
    game.type = 'module'
    game.src = window.__PORTAL_GAME_ENTRY__
    document.head.append(game)
  })
})()
