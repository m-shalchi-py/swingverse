# Deploy on Runflare (Node.js service)

This folder is one Node.js app: it serves the portal AND runs the online-multiplayer relay (/relay).
No npm install needed (zero dependencies). Start command: `npm start` (= `node server.js`).

1. Panel (portal.runflare.com): create a project, then a NodeJS service in it.
   - Read the docs page "فعالسازی websocket" (docs.runflare.com/general/) and enable websocket for the service.
   - The app listens on the PORT environment variable (default 3000). Set the service port to match.
   - Set ADMIN_PASSWORD to a strong unique value before public deployment (user: admin). The test version retains the original fixed default.
2. Install the CLI:
   - Mac/Linux:  /bin/bash -c "$(curl -fsSL https://get.runflare.com/install.sh)"
   - Windows:    powershell -Command Invoke-WebRequest -Uri https://get.runflare.com/install.bat -OutFile install.bat; ./install.bat
3. In THIS folder (where server.js is):  runflare login   then   runflare deploy
   (pick the project and the service). Later deploys send only changed files.
4. Check:  runflare logs -f   and open https://<your-domain>/healthz  (should print: ok)
   HTTPS is required for online play: enable SSL / temporary domain from the docs "general" section.

Add a game: put its folder in public/games/<name>/ and add one object to public/games.js.
Update the site: edit files, run `runflare deploy` again.

## Vite/React games (uno-game, russian-roulette, tankonline)
Source projects live in game-sources/<id>/ (NOT public). The browser cannot run them as-is; they must be built once on your computer:
    node tools/build-game.mjs uno-game
(needs Node 18+ and internet). It copies the built game to public/games/uno-game/. Then set status "live" in public/games.js and upload.
Do not upload node_modules.
Online games built with PeerJS (like tankonline) already use the relay: their source imports /sdk/relay-peer.js (see game-sources/tankonline/src/game/network.ts).

## Chat room (/chat)
Anonymous public chat on the same server (WebSocket). Messages live only in server memory (last 100). Optional env vars:
- CHAT_DISABLED=1      turn the chat off
- CHAT_BANNED=word1,word2   block messages/nicknames containing these words
- CHAT_MAX_CLIENTS (default 500), CHAT_MAX_PER_IP (default 6)
Links/URLs are blocked, messages are limited to 300 chars and ~1 message per second.

## Voice calls (/voice)
Voice rooms (up to 8 people) run on the same server: audio is forwarded over WebSocket, no WebRTC/TURN needed.
Needs HTTPS (browsers only allow the microphone on secure pages). Optional env vars:
- VOICE_DISABLED=1   turn voice calls off
- VOICE_MAX_CLIENTS (default 200), VOICE_MAX_PER_IP (default 4)
Bandwidth: about 128 kbit/s per person while speaking (silence is not sent). Server load grows with (speakers x listeners).
