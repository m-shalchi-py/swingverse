# مجموعه‌ی پرامپت‌ها

## ۱) پرامپت تصویر کارت و بنر (به انگلیسی بده؛ نسبت ۴:۵ برای کارت، ۱۶:۹ برای بنر)

نکته‌ها: داخل تصویر متن نباشد (فارسی را خراب می‌نویسند)، پایین تصویر کمی جای خالی باشد (اسم بازی روی آن می‌نشیند)، سبک همه‌ی کارت‌ها یکی باشد (سینمایی، گرم و نرم، بدون نئون).

**پدافند هوایی**
```
Cinematic night view of an Iranian city skyline from a rooftop anti-aircraft gun position, tracer fire arcing into a dark blue sky, silhouettes of helicopters and jets, warm amber city lights below, volumetric smoke, dramatic low-angle composition, painterly game key art, rich navy and amber palette, soft film grain, empty dark space at the bottom third, no text, no logos --ar 4:5
```
**نبرد تانک‌ها**
```
Epic 3D game key art of an armored tank charging across a desert battlefield at golden hour, dust clouds and soft sunbeams, other tanks as silhouettes in the distance, fuel tanks and concrete ruins on the horizon, warm sand, bronze and olive palette, shallow depth of field, stylized realistic render, empty dark gradient at the bottom third, no text, no logos --ar 4:5
```
**اونو سه‌بعدی**
```
Colorful 3D render of playing cards flying and fanning above a dark green felt table, glossy red, yellow, blue and green cards with rounded corners and soft shadows, warm spotlight from above, floating confetti sparkles, cozy family game night mood, clean toy-like premium style, one card sharply in focus in the center, space for a title at the bottom, no readable text or numbers --ar 4:5
```
**رولت روسی**
```
Moody still-life of an antique revolver lying on a dark green baize card table, a single spotlight from above, one brass bullet beside it, smoky cinematic haze, deep burgundy, black and old-gold palette, shallow depth of field, tense atmosphere, no people, no blood, no violence shown, empty dark space at the bottom third, no text --ar 4:5
```
**استیکمن پارتی** (جدید)
```
Playful 3D party game key art: four colorful stick-figure characters (pink, blue, yellow, green) mid-action on a glossy arena floor, confetti and soft spotlights, bouncy toy-like style, rounded shapes, warm vibrant palette on a deep navy background, friendly energetic mood, empty space at the bottom third, no text, no logos --ar 4:5
```
**نبرد پهپادها** (کاور تازه)
```
Cinematic key art of a combat drone banking over the Persian Gulf at sunset, warm amber and teal sky, sea haze, dramatic low angle, subtle motion blur, painterly realistic game art, empty dark gradient at the bottom third, no text, no logos --ar 4:5
```
**پرامپت منفی** (برای ابزارهایی که دارند)
```
text, letters, watermark, logo, blurry, low quality, extra fingers, neon colors, cyberpunk, glitch, gore, blood
```
بعد از ساختن: به WebP تبدیل کن (squoosh.app)، زیر ۲۰۰ کیلوبایت، و با اسم‌های `public/covers/<id>-cover.webp` و `<id>-banner.webp` بگذار.

---

## ۲) پرامپت برای هوش مصنوعی سازنده‌ی بازی: «بازی را آماده‌ی پورتال کن»
(وقتی یک بازی جدید می‌سازی یا سفارش می‌دهی، این را به اول پرامپتت اضافه کن.)

```
This game will be hosted inside my own game portal at /games/<game-id>/index.html and shown in an <iframe>.
Many players are on slow, restricted internet (Iran), so:
1. No external requests at all: no CDN scripts, no Google Fonts, no analytics, no remote images/audio.
   Bundle everything (npm packages, @fontsource fonts). Persian UI must be RTL with the Vazirmatn font.
2. Deliver ONE self-contained index.html (Vite + vite-plugin-singlefile, assetsInlineLimit very high,
   base "./") or a single hand-written HTML file. `npm run build` must be just `vite build`.
3. It must work inside an iframe: full viewport (100dvh), no alert/confirm/prompt, no window.top/parent access,
   no links that open other sites, no scrolling of the page, touch + keyboard support, audio only after a user gesture.
4. No backend and no database. If the game is online multiplayer, do NOT use PeerJS's public server, WebRTC STUN/TURN,
   Firebase or Socket.IO. Use my relay: include <script src="/sdk/relay-peer.js"></script> in <head> and use
   window.__RelayPeer (PeerJS-compatible): new __RelayPeer(id?), peer.on('open'|'connection'|'error'|'disconnected'),
   peer.connect(id,{metadata}), conn.on('open'|'data'|'close'), conn.send(obj), conn.close(), peer.reconnect(), peer.destroy().
   Messages must be plain JSON (no Map/Set/typed arrays/undefined/NaN), <= 200 KB, <= 300 messages/second.
   Prefer a host-authoritative design: the room creator's browser simulates and broadcasts snapshots (<= 30/s),
   guests send small inputs. Room code = peer id prefix + code. Handle host leaving (guests return to the menu).
5. Show a short Persian message if window.__RelayPeer is missing; local/offline modes must still work.
6. Keep it fast: pause rendering when the tab is hidden, cap devicePixelRatio at 2, work on phones.
Deliver: the full source (without node_modules), the built single index.html, and a short README with the build command.
```

---

## ۳) پرامپت شروع برای چت جدید با هوش مصنوعی
داخل فایل `HANDOFF-FOR-AI.md` (بخش ۰) هست. فایل را کامل بچسبان و آن پرامپت را بفرست.
