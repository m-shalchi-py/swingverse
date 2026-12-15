# HANDOFF — "Gamekhooneh" (گیم‌خونه) online game portal

Document date: 2026-11-12 · server build marker: `2026-10-23a`
Written by Claude for the project owner, so that **another AI assistant (or developer) can continue the work without the original conversation.**

---

## 0. How to use this document

**Owner:** paste this whole file into a new chat (Claude recommended), attach `game-portal-node.zip` if you can, and send the starter prompt below.

### Starter prompt (copy this)
```
You are taking over an existing project. Read the attached HANDOFF document completely before doing anything.
It describes a Persian (RTL) online game portal: a zero-dependency Node.js server (static site + WebSocket relay
for online games + anonymous chat + voice calls) and several browser games. I am the owner; I write Persian,
I am not a developer, and I deploy by uploading a zip to a free Runflare Node service.
Rules: (1) Reply to me in simple Persian unless I write English. (2) Before changing code, read the relevant files in
the zip; do not rely on memory. (3) Never claim something works unless you ran it; say clearly what you could not test.
(4) Keep the server dependency-free. (5) After each change, bump BUILD in server.js and the ?v= query in public/index.html,
rebuild the zip, and tell me exactly what to upload. (6) Be economical with tokens: no long explanations I did not ask for.
First, confirm you understood the project in 5 lines, list the "untested / known issues" from section 9, and ask me what to do next.
```

---

## 1. The owner and how to work with them

- Persian speaker, lives in Germany; the **players are mostly in Iran** (slow, filtered internet; many foreign services blocked or throttled — Cloudflare Pages was too slow/flaky for them; PeerJS's public servers, Google STUN and Google Fonts are unreliable there).
- Not a programmer. Uses a **Windows laptop**. Needed a Notepad-free workflow, so everything is zip-in/zip-out, plus a double-click `build-all.bat`. At one point their C: drive was full (`ENOSPC`) during `npm install`.
- Games were made with AI tools (arena.ai etc.). Owner sends zips of games; some are single-file HTML, some Vite/React source, one was a Next.js app.
- Wants: professional, calm, rounded "premium game store" look (no neon, no sharp/angular shapes, no glitch/scanlines, **no emoji in the portal UI**), lots of tasteful animation, mobile-friendly, simple code they can maintain.
- **Cares about token usage** ("don't burn tokens"). Prefer short, direct answers; do not rebuild things needlessly.
- Prefers being told plainly what is untested. Appreciates exact step lists they can copy.
- Hosting decision: **Runflare free plan** (3 GB RAM, 1.5 GHz CPU, 3 GB disk, 2 deployments, "unlimited" traffic). They upload the zip through the Runflare web panel (not the CLI). Cloudflare was dropped; a Cloudflare Tunnel from their own PC was discussed as a temporary test option but not chosen.

---

## 2. Product summary

A Persian RTL site that lists browser games and plays them **inside the portal** (iframe, same page). Features: sidebar (auto-built from `games.js` genres + player-mode filters), hero carousel of featured games, rails, grid with search/filters/sort, game detail modal, loading screen with tips, favorites and best scores (localStorage), dark/light theme, search dropdown, game page toolbar (like/share/restart/fullscreen), **anonymous chat room**, **voice calls (≤8 people)**, online multiplayer via a **relay**, an `/admin/` page that only generates a new `games.js`.

Hard constraints: works with **no external requests** (no CDN, no Google Fonts); HTTPS required for the microphone; server must stay dependency-free (Runflare deploy simplicity); no database.

---

## 3. Current state

| Item | State |
|---|---|
| Portal (home, sidebar, hero, rails, modal, search, theme, mobile) | Done, browser-tested (Chromium, incl. mobile emulation) |
| `server.js` (static + `/relay` + `/chat` + `/voice`) | Done, protocol- and browser-tested |
| Games live: `air-defense`, `drone-warfare`, `tankonline`, `uno-game`, `russian-roulette` | Built by owner with `build-all.bat` (reported OK); load without errors in my tests; real gameplay with 2+ people **not tested** |
| `stickman-party` | **Source converted and ready in `game-sources/stickman-party`, never built.** `games.js` status `soon` (build-all flips it to `live`) |
| Demo placeholder games `demo-*` | Still in `games.js`/`_template`; should be deleted |
| Deployment | Owner deployed earlier versions on Runflare via web upload; **latest build (`2026-10-23a`: voice calls) and stickman not yet confirmed deployed**; WebSocket support on Runflare not confirmed |

---

## 4. Repository map

```
server.js                    zero-dependency Node 18+ server (≈24 KB)
package.json                 {"scripts":{"start":"node server.js"}}, no dependencies
Dockerfile / .dockerignore   only if a host wants Docker
build-all.bat                Windows launcher for tools/build-all.mjs (checks Node, runs it)
tools/build-all.mjs          for each game-sources/<id> with package.json: rm node_modules → build-game → goLive(id) in games.js → rm node_modules;
                             then localize-game for public/games/air-defense
tools/build-game.mjs         npm install (if needed) + npm run build; copies dist/* to public/games/<id>/ (REMOVES that folder first); warns about
                             /src/main.tsx leftovers, assets/ folder, external URLs
tools/localize-game.mjs      downloads CDN files referenced by importmap/script tags of a single-file game into <game>/vendor/ and rewrites links;
                             replaces Google Fonts with local Vazirmatn
game-sources/                raw Vite sources (NOT served): tankonline, uno-game, russian-roulette, stickman-party
public/                      everything served
  index.html                 shell; header buttons (#menu, search, #voiceBtn, #theme); sections #hero #stats #rails #chat #all #player; inline error-box script
  site.config.js             `const site = {name, tagline, accent, theme, footer, tips}`
  games.js                   `const games = [...]` (plain script, NOT a module); see schema below
  css/tokens.css             design tokens (CSS variables)
  css/style.css              all styles; the END of the file holds the mobile overrides, chat, voice
  js/main.js                 portal logic (~414 lines)
  js/chat.js                 chat UI → window.GxChat {open, close}
  js/voice.js                voice UI + audio → window.GxVoice {open, close, leave, state, stats()}
  sdk/relay-peer.js          window.__RelayPeer (PeerJS-compatible) over WebSocket /relay
  admin/index.html           form → downloads a new games.js (does not modify the site)
  covers/<id>-cover.webp, <id>-banner.webp
  fonts/vazirmatn.woff2      variable font, local
  games/<id>/index.html      the games; air-defense has vendor/ (three.js, addons, tailwind)
docs/                        guides and test scripts (this file)
```

Classic scripts (not ES modules) on purpose: the site must also open by double-clicking `index.html`. `games.js` declares `const games`; `site.config.js` declares `const site`.

### games.js schema
```js
{ id, title, shortDesc, longDesc, genre, tags[], players: "single"|"multi"|"both"|"online", platforms: ["desktop","mobile"],
  cover: { colors:[c1,c2,c3], image:"", banner:"" }, accent, path, controls:[{keys:[],label:""}],
  status: "live"|"soon", featured: bool, addedAt: "YYYY-MM-DD" }
```
`players:"both"` matches single AND multi filters. New `genre` values create sidebar entries automatically (icon map `GI` in main.js; "کارتی" and "شانسی" icons were added; unknown genres get a gamepad icon).

### main.js internals (names as of this build)
State object `st` (`view`, filters, sort…). Key functions: `route()` (hash router for `#/play/<id>`, `#/chat`), `setView(v)` / `applyView()` (home | new | popular | favs | genre | players | chat — controls which of `#hero #stats #rails #all #chat` are shown and calls `GxChat.open/close`), `showPlayer(g)`/`leavePlayer()` (game page with iframe, toolbar), `launch()` (loader), `renderSide()` (sidebar, includes the "جامعه → چت‌روم" item), `renderHero/Rails/Grid/Filters/Stats`, `card()`, `cover(g, wide)` (uses `banner` for wide, else `image`, else gradient from colors), `toast()`. localStorage keys: `gx:best:<id>`, `gx:favs`, `gx:nick` (chat/voice nickname), `gx:pin` (sidebar pinned), `gx:theme`.

### CSS notes
- Sidebar: desktop = mini icon rail that expands on hover; **mobile (<900px) = drawer hidden with `clip-path` (not off-screen transform)** — an off-screen fixed element made mobile browsers zoom out.
- `.hero` uses `aspect-ratio:21/9` on desktop; on ≤700px (and short landscape) `aspect-ratio:auto` with min-height — otherwise it overflowed horizontally.
- `.player`/`.stage` grid uses `minmax(0,1fr)` and `.frame{width:min(100%, calc(76dvh*16/9))}` — fixed an earlier overflow where the game frame spilled out to the left (RTL).
- Mobile/chat/voice rules are appended at the end of `style.css`.

---

## 5. Server (`server.js`)

**HTTP:** static files from `public/` with gzip (cached in memory), ETag/304, per-path Cache-Control (`/`, `index.html`, `games.js`, `site.config.js` = no-cache; fonts immutable 1y; `/games/*` 1h; css/js 10 min), path-traversal guard, dotfile block, `404.html`, `/healthz` → `ok build <BUILD>`, optional Basic auth on `/admin*` when `ADMIN_PASSWORD` is set (user `admin`).

**WebSocket:** hand-written RFC 6455 implementation. `WsClient` base class (framing, ping/pong, 256 KB max frame, `sendLossy`, `onBinary`) → `Client` (relay), `ChatClient`, `VoiceClient`. Keepalive pings every 25 s, drop after 70 s silence. Upgrade paths: `/relay?id=<peerId>`, `/chat`, `/voice`.

### 5.1 `/relay` protocol (used by `relay-peer.js`)
Client→server JSON: `{t:"connect",dst,meta}`, `{t:"data",dst,d}`, `{t:"close",dst}`, `{t:"ping"}`. Server→client: `{t:"open",id}`, `{t:"incoming",src,meta}`, `{t:"connected",dst}`, `{t:"data",src,d}`, `{t:"closed",src}`, `{t:"error",type,dst?}` (`invalid-id|unavailable-id|server-error|peer-unavailable`).
Rules: id `^[A-Za-z0-9_-]{1,80}$`, unique; data only flows between connected pairs; ≤8 partners per peer, ≤400 msgs/s per socket (then close 1008), `MAX_PEERS` 2000; a socket with >2 MB buffered is dropped.
`relay-peer.js` API: `new __RelayPeer(id?)` (random id `p-…` if omitted/object), `on('open'|'connection'|'error'|'disconnected'|'close')`, `connect(id,{metadata})`, `reconnect()`, `destroy()`; connection: `on('open'|'data'|'close')`, `send(obj)`, `close()`, `open`, `peer`, `metadata`, `dataChannel.bufferedAmount`. **Messages must be JSON-serializable.**

### 5.2 `/chat`
Client→server: `{t:"join",name}`, `{t:"msg",text}`, `{t:"room",game,code}`, `{t:"ping"}`. Server→client: `{t:"welcome",name,history,online}`, `{t:"msg",id,name,text,ts}`, `{t:"msg",kind:"room",id,name,game,code,ts}`, `{t:"online",n}`, `{t:"error",reason}` (`name|rate|link|banned|room|busy|disabled`).
Rules: name 2–20 chars (duplicates get " 2"…), text ≤300 chars, ≥700 ms between messages and ≤6 per 10 s, URLs/domains blocked by regex, control + bidi characters stripped, optional `CHAT_BANNED` word list, last 100 messages in memory, ≤500 clients, ≤6 per IP (IP from `x-forwarded-for` first value). The UI renders with `textContent` only.

### 5.3 `/voice`
Control JSON: `{t:"join",room,name}` (room `^[A-Z0-9]{3,10}$`, uppercased), `{t:"mute",m}`, `{t:"lock",v}` (owner), `{t:"kick",id}` (owner), `{t:"leave"}`, `{t:"ping"}`. Server→client: `{t:"welcome",id,owner,locked,members[]}`, `joined`, `left`, `mute`, `owner`, `lock`, `kicked`, `{t:"error",reason}` (`room|name|locked|full|busy|disabled`).
Audio is **binary**: client→server `[0x01, ...640 µ-law bytes]` (40 ms @16 kHz), server→others `[0x02, speakerId, ...bytes]` (lossy: dropped when a receiver's buffer > 128 KB). ≤60 packets/s per speaker. Max 8 per room, ≤200 rooms, `VOICE_MAX_CLIENTS` 200, ≤4 sockets per IP. Owner = first joiner; handed to the lowest id when the owner leaves.
Client (`voice.js`): `getUserMedia` (echoCancellation/noiseSuppression/AGC) → **AudioWorklet** (Blob module built from `createEncoder.toString()`; ScriptProcessor fallback) → box-filter resample to 16 kHz → µ-law → simple VAD gate (adaptive noise floor, 8-frame hangover; silence not sent). Playback: per-speaker jitter buffer (start 120 ms, drop if >600 ms behind) via `AudioBufferSourceNode` at 16 kHz into a master gain. Works with **HTTPS or localhost only**. Call lives in the portal page, so it survives opening a game (`#/play/…`). Invite link `/#/voice/CODE`.

### 5.4 Environment variables
`PORT` (3000), `ADMIN_PASSWORD`, `MAX_PEERS` (2000), `CHAT_DISABLED=1`, `CHAT_BANNED=a,b`, `CHAT_MAX_CLIENTS` (500), `CHAT_MAX_PER_IP` (6), `VOICE_DISABLED=1`, `VOICE_MAX_CLIENTS` (200), `VOICE_MAX_PER_IP` (4).

---

## 6. Games

| id | Type / source | Online? | Notes |
|---|---|---|---|
| `air-defense` | single-file HTML, three.js + Tailwind browser build via importmap | no | CDN files localized to `vendor/` by `tools/localize-game.mjs` (importmap rewritten, Google Fonts removed). Originally depended on jsdelivr. |
| `drone-warfare` | single-file built React/Three.js bundle (~1.1 MB) | yes, PeerJS → relay | **Patched the minified bundle:** `var $4=K0;` → `var $4=window.__RelayPeer\|\|K0;` and added `<script src="/sdk/relay-peer.js">` in `<head>`. Fonts changed from Google to `/fonts/vazirmatn.woff2`. Original build read `VITE_PEER_HOST/PORT/PATH/SECURE/ICE_SERVERS` (a self-hosted PeerServer was possible; we chose the relay because TURN/UDP is not available on PaaS). Room ids look like `gulf-thunder-v3-<CODE>`; guests use `gulf-thunder-v3-pilot-…`. Messages are plain objects. |
| `tankonline` | Vite+React+TS (`game-sources/tankonline`), `@fontsource` fonts, PeerJS | yes (up to 10 players) | `src/game/network.ts` patched: `Peer` = `window.__RelayPeer \|\| RealPeer`; guest creates `new Peer({debug,config})` without id (shim supports it); uses `peer.reconnect()`. Script tag added to `index.html`. Built by the owner; not play-tested here. |
| `uno-game` | Vite+React+TS | yes (rooms) | Originally "rooms" used `BroadcastChannel` (same browser only). Added `src/game/relayChannel.ts` (`RelayChannel` + `openChannel`): host registers `uno3d-room-<CODE>`, guests connect and retry until the host exists, host rebroadcasts to all, synthetic `{t:'bye',id}` when a guest drops. `store.ts` uses `openChannel`. Falls back to BroadcastChannel if the SDK is absent. Fonts bundled with `@fontsource` (Vazirmatn + Lalezar). Logic tested in a browser; full UI not. |
| `russian-roulette` | Vite+React+TS | no (local 2–6 players) | Fonts via `@fontsource`. |
| `stickman-party` | **Rewritten** Vite+React+TS (16 mini-games, `src/game/**` unchanged) | yes (≤4 players, host-authoritative) | See 6.1. Never built by me (no network in my sandbox). |

### 6.1 Stickman Party conversion (important)
The original ZIP was a Next.js 16 + PostgreSQL/drizzle app with `/api` routes, an in-memory server hub, SSE + polling, a leaderboard and match recording. The owner did **not** want a database or leaderboard, and wanted a single-file build on the portal server. Done:
- Removed: Next.js, drizzle, pg, dotenv, `src/app/api/**`, `src/db`, `src/server/records.ts`, leaderboard page, public room list, SSE/poll `NetClient`. `/images/hero.jpg` was referenced but missing from the zip → replaced by a CSS gradient.
- New stack: Vite 7 + React 19 + Tailwind 4 + `vite-plugin-singlefile` (same config/versions as the other games the owner successfully built). `npm run build` = `vite build` (no `tsc`, so type errors cannot block the build); `typecheck` is separate. Hash routing in `src/App.tsx`: `#/`, `#/local`, `#/online`, `#/online/CODE`.
- Online = **host-authoritative over the relay**: `src/online/hostSession.ts` is the old `hub.ts` logic for one room (fixed-step sim via `createMatch/stepMatch/snapshotMatch`, `STEP`, accumulator; presence `STALE` 20 s; settings/start/lobby/kick/color/name; `ser()` strips `$` keys and rounds floats; ticker runs in a Blob Web Worker so a background tab is not throttled). `relayHost.ts`: `createRoom()` registers peer `sp-<CODE>` (retries on `unavailable-id`), accepts guests, `runAction()`, `HostLink` (host's own UI link, no network), `getHosted/closeHosted/markAutoJoin/takeAutoJoin`; closes the room on `pagehide`. `guestLink.ts`: `GuestLink` (retries `peer-unavailable` ~5×0.7 s, 8 s join timeout, ping every 4 s, acks for actions).
- Wire protocol — guest→host: `{t:"join",name,color}`, `{t:"in",b,d,s}` (input), `{t:"act",id,action,...}` (color/name/settings/start/lobby/kick), `{t:"ping"}`, `{t:"resync"}`, `{t:"leave"}`; host→guest: `{t:"welcome",pid,room}`, `{t:"join-err",error}`, `{t:"room",room}`, `{t:"snap",full,s}` (`s` = JSON string from `ser()`), `{t:"ack",id,error?}`, `{t:"gone",reason}`.
- Consequence: **if the host closes the tab the room ends** for everyone; a locked phone pauses the game.
- Tested in Node against the real relay (host + guests: permissions, full room at 4, start, snapshots ≥30/s, inputs, late joiner gets a full snapshot, kick, lobby, wrong code, host leave). **Not tested:** React UI, the actual Vite build, rendering/canvas, audio.

---

## 7. Build & deploy workflow

1. `build-all.bat` (Windows, needs Node LTS + internet + ~3–4 GB free disk). Per game: removes `node_modules`, `npm install`, `npm run build`, copies output to `public/games/<id>/`, flips `status:"soon"`→`"live"` in `games.js` (syntax-checked with `new Function`), removes `node_modules` again. Then localizes `air-defense`.
2. Before zipping for upload: move `game-sources/` out (not needed on the server).
3. Zip the project folder so that **`server.js` is at the zip root** (nested folder = broken deploy).
4. Release hygiene: change `BUILD` in `server.js`, change `?v=` in `public/index.html` (css/js/config/games/chat/voice), upload, open `/healthz`.
5. Runflare panel: NodeJS service, **enable websocket**, **enable SSL**, set `PORT` to match, set `ADMIN_PASSWORD`.
6. Runflare CLI (optional): install `curl -fsSL https://get.runflare.com/install.sh | bash` (Win: `install.bat` from `get.runflare.com`), `runflare login`, `runflare deploy`, `runflare logs -f`. `docs.runflare.com` blocks bots: ask the owner to save pages (`.mhtml`, decode as UTF-8) or paste text; Persian text from `.mhtml` must be decoded manually (`payload.decode('utf-8')`).
7. Unknowns to verify with the owner/Runflare: real "unlimited traffic" fairness limit, idle sleeping on the free plan, default port, websocket behavior.

Hosting guidance already given: it needs a **server** (long-running Node + WebSocket), not shared PHP hosting; ≥1 core, 512 MB–1 GB RAM, ≥1 GB disk, HTTPS, WebSocket, single instance (state is in memory), bandwidth is the real cost. **Measured here (1 core sandbox):** 100 voice users in 25 rooms, all speaking: ~4% of a core, 47→61 MB RSS, 100% packet delivery. **Estimated (not measured):** ~128 kbps per speaker × listeners ≈ 0.2 GB per 4-person room-hour; 100 simultaneous speakers ≈ 40 Mbps worst case.

---

## 8. Testing guide (for the assistant)

**Sandbox facts that bit me:** no internet (cannot `npm install`/`vite build`); working folders (`/home/claude`, `/tmp`) can be wiped between turns — keep deliverables in `/mnt/user-data/outputs` and re-extract the latest zip when starting; `sh` has no brace expansion (`{a,b}` created a literal dir); `pkill -f "node server.js"` killed my own shell; background servers die between tool calls unless started with `(PORT=… setsid nohup node server.js > log 2>&1 &)` in the same command; never put a `|` pipe that closes early on Python scripts (BrokenPipe).
**Available:** Node 22 (global `WebSocket`, `module.stripTypeScriptTypes` for `.ts`), Playwright+Chromium (Python), a global `tsc` (TS 6, needs `"ignoreDeprecations":"6.0"` with `baseUrl`; no React types → use stub declarations; only for rough checks).
**Voice in Chromium:** launch with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required` and `permissions=["microphone"]`; read `GxVoice.stats()` (`sent`, `recv`, `rms` of the output analyser).
**TS logic in Node:** copy `src` to a temp folder, rewrite `@/…` and relative imports to explicit `.ts` paths, set `globalThis.window = globalThis; globalThis.addEventListener=()=>{}; globalThis.location={protocol:"http:",host:"localhost:PORT"}`, eval `public/sdk/relay-peer.js`, import the `.ts` modules and drive them (this is how the stickman host/guest logic and UNO's `RelayChannel` were tested). Parameter properties/enums are not supported by strip-only mode.
**Scripts kept in `docs/tests/`:** `regress.py` (home + relay + chat + voice), `voice_ui.py` (two-browser voice call incl. mobile), `voice_srv.mjs`/`voice_full.mjs` (voice protocol: join, audio, limits, lock, kick, owner handoff, full room), `load.mjs` (voice load). Edit the ports at the top. Earlier ad-hoc tests (relay echo, chat protocol, stickman online, UNO channel) were written inline and not saved; recreate from section 5/6 protocols.

---

## 9. Known issues, risks, untested (read before promising anything)

1. **Stickman Party has never been built or run in a browser.** Expect possible build/type/runtime errors; ask the owner for the last 40 lines of `build-all` output. UI (OnlineLobby/OnlineRoom adapted from the original) is unverified.
2. Real gameplay of tank/UNO/roulette online with 2+ humans: untested. UNO "online" rooms rely on host browser staying open.
3. Runflare specifics unverified (WebSocket enablement, sleeping, fair use, speed from Iran). Cloudflare is slow/unreliable from Iran (owner's report).
4. Voice: quality/echo/latency on real devices untested; needs headphones; no AEC guarantee for game audio in the same page. WebSocket/TCP head-of-line blocking can add jitter.
5. Chat/voice are anonymous: spam and abuse are possible; only basic filters, lock and kick exist (no report/ban).
6. In-memory state: restart wipes chat, rooms, calls.
7. `build-all` deletes `public/games/<id>` before copying — never keep hand-made files there (covers live in `public/covers/` for this reason).
8. Hand-editing `games.js` caused a stray `T` syntax error once; recommend `/admin/` generator. The inline error box in `index.html` shows all errors stacked.
9. Demo entries (`demo-*`) and `public/games/_template` should be removed before real launch.
10. The `drone-warfare` patch is a one-line edit of a minified bundle; a rebuild from source loses it (the source was not provided).
11. Security notes: `/admin/` is public unless `ADMIN_PASSWORD` is set; X-Forwarded-For is trusted for per-IP limits (fine behind the host's proxy, spoofable otherwise).

---

## 10. Backlog (owner-approved ideas, none started)

Build + test stickman; test from inside Iran; cover images for stickman and drone; remove demos; report/ban in chat and voice; leaderboard (needs storage); UNO spectator/reconnect; push-to-talk option in voice; PWA install; fixed domain; Iranian VPS if traffic grows (then Nginx with WebSocket + Let's Encrypt).

---

## 11. Conversation timeline (condensed)

1. Owner had several arena.ai-made games; asked for a prompt, then wanted me to build the site. First themes (war, neon) rejected → "premium game store" (dark, soft, rounded, one accent, procedural gradient covers).
2. Built the shell only (no games): `site.config.js`, `games.js`, `tokens.css`, README. Iterated: sidebar (icon rail → hover expand), rails, poster cards, animated background, genre icons, player modes (local/online), game page inside the portal, search drawer, `/admin/` generator, slow-loading fixes.
3. Cloudflare Pages was flaky → researched Iranian hosts → Runflare free plan; Docker/nginx variant produced; then realized games need online → **Node server**, replacing static hosting.
4. Diagnosed PeerJS dependence of drone-warfare → **relay** + `relay-peer.js`; fonts localized; fixes for stuck loader, overflowing game frame, `games.js` syntax error (+ stacked error box), cache busting.
5. Added games (air-defense, tank, uno, roulette), build tooling and a Windows launcher; fixed `ENOSPC` handling; copy/cover images produced from image-generation prompts and converted to WebP.
6. Stickman Party: another AI (Next.js template) could not convert it → I converted it myself (section 6.1).
7. Mobile layout fixes; chat room; voice calls; hosting-spec advice and measurements; Cloudflare Tunnel discussion; decision to use Runflare free plan; this documentation.

---

## 12. Reply-style rules for this owner
Persian, simple words, short paragraphs; copy-paste commands in code blocks; say plainly what is untested; give numbered steps for anything they must do on Windows; no heavy theory; deliver zips via files, not pasted code; do not mention internal tooling; do not over-apologize.
