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
  style.textContent = `#portal-quality{position:fixed;inset:0;z-index:9999;overflow:auto;display:grid;place-items:center;padding:20px;background:radial-gradient(ellipse at 15% 0%,#6e4756,transparent 53%),linear-gradient(135deg,#16152b,#32243b 70%,#533448);color:#fff2dc;font-family:Tahoma,Arial,sans-serif;box-sizing:border-box}
  #portal-quality *{box-sizing:border-box}#portal-quality .pq-card{width:min(100%,650px);background:#1d1a30ee;border:1px solid #f4c4a635;border-radius:22px;padding:clamp(20px,4vw,36px);box-shadow:0 20px 80px #08071199}
  #portal-quality .pq-kicker{color:#ffa88b;font-size:12px;letter-spacing:.1em;direction:ltr;text-align:right}#portal-quality h1{font-size:clamp(23px,4vw,32px);line-height:1.5;margin:4px 0}#portal-quality p{line-height:1.8}#portal-quality .pq-intro,#portal-quality .pq-foot{color:#cdc1bd;font-size:13px}#portal-quality fieldset{border:0;margin:18px 0;padding:0}#portal-quality legend{font-weight:bold;margin-bottom:10px}#portal-quality .pq-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
  #portal-quality .pq-option{cursor:pointer;display:flex;align-items:flex-start;gap:10px;background:#ffffff0b;border:1px solid #ffffff23;border-radius:12px;padding:12px;transition:border-color .15s,background .15s}#portal-quality .pq-option:has(input:checked){border-color:#ffad8a;background:#ff9d791a}#portal-quality input{accent-color:#ff9b79;margin-top:5px;flex:none}#portal-quality .pq-copy{display:block;min-width:0}#portal-quality strong{font-size:15px}#portal-quality small{display:block;color:#d5c7c3;line-height:1.65;font-size:12px;margin-top:4px}#portal-quality .pq-badge{display:inline-block;margin-right:6px;color:#ffcf9c;font-size:10px}#portal-quality button{width:100%;border:0;border-radius:12px;padding:14px;background:#ffab87;color:#24172b;font-weight:bold;font-size:16px;cursor:pointer}#portal-quality button:hover{background:#ffc2a4}#portal-quality :focus-visible{outline:3px solid #ffe5b4;outline-offset:3px}@media(max-width:480px){#portal-quality{padding:12px}#portal-quality .pq-options{grid-template-columns:1fr}#portal-quality .pq-card{margin:auto;padding:20px}}`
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
