# Test scripts (ad-hoc, used during development)

Run a server first (from the project root), then edit the port constant at the top of each script and run it:

    VOICE_MAX_PER_IP=1000 PORT=8250 node server.js &
    python3 docs/tests/regress.py          # home, relay echo, chat, voice (needs Playwright + Chromium)
    python3 docs/tests/voice_ui.py         # two-browser voice call (desktop + mobile emulation), uses a fake microphone
    node docs/tests/voice_srv.mjs          # voice protocol checks (Node 22, global WebSocket)
    node docs/tests/voice_full.mjs         # 8-person room limit (run the server with VOICE_MAX_PER_IP raised)
    ROOMS=25 PER=4 SECS=12 node docs/tests/load.mjs   # voice load (everyone speaking)

Ports are hard-coded: regress.py -> 8250, voice_ui.py -> 8240, voice_srv.mjs -> 8230, voice_full.mjs -> 8231, load.mjs -> 8260.
Chromium flags for voice tests: --use-fake-device-for-media-stream --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required
