# استیک پارتی (نسخه‌ی استاتیک)

بازی بدون سرور و بدون دیتابیس. یک فایل `dist/index.html` می‌سازد.

## دستورها
    npm install
    npm run build        # خروجی: dist/index.html (همه‌چیز داخل یک فایل)
    npm run dev          # برای توسعه
    npm run typecheck    # بررسی نوع‌ها (اختیاری)

## بازی آنلاین
- میزبان همان کسی است که «ساخت اتاق» را می‌زند. منطق مسابقه روی مرورگر او اجرا می‌شود (src/online/hostSession.ts).
- مهمان‌ها از طریق رله‌ی سایت (`/sdk/relay-peer.js` → `window.__RelayPeer`) به `sp-<کد اتاق>` وصل می‌شوند.
- روی سایتی که `/sdk/relay-peer.js` ندارد، دکمه‌ی آنلاین پیام «در این حالت در دسترس نیست» نشان می‌دهد؛ بازی محلی کار می‌کند.
- اگر میزبان تب را ببندد، اتاق بسته می‌شود.

## ساختار
    src/game/        منطق و رندر مینی‌گیم‌ها (بدون تغییر نسبت به نسخه‌ی قبل)
    src/online/      hostSession (منطق اتاق)، relayHost (ساخت اتاق + HostLink)، guestLink (مهمان)، relay (تایپ SDK)
    src/components/  LocalGame، OnlineLobby، OnlineRoom، GameStage، GameIcon
    src/pages/Home   صفحه‌ی اصلی؛ مسیرها با hash: #/  #/local  #/online  #/online/ABCDE
