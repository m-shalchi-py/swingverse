import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
        mk=lambda w,h,mob=False: b.new_context(viewport={"width":w,"height":h},permissions=["microphone"],is_mobile=mob,has_touch=mob)
        A=await (await mk(1280,800)).new_page(); B=await (await mk(390,844,True)).new_page()
        for pg,n in ((A,"A"),(B,"B")):
            pg.on("pageerror",lambda e,n=n: print(n,"PAGEERR",e)); pg.on("console",lambda m,n=n: print(n,"console",m.text[:140]) if m.type=="error" else None)
            await pg.goto("http://localhost:8240/"); await pg.wait_for_timeout(1500)
        await A.click("#voiceBtn"); await A.fill("#vName","علی"); await A.click("#vpanel .btn--soft"); code=await A.input_value("#vCode"); print("code:",code)
        await A.click(".vjoin"); await A.wait_for_timeout(1800)
        await B.click("#voiceBtn"); await B.fill("#vName","سارا"); await B.fill("#vCode",code); await B.click(".vjoin"); await B.wait_for_timeout(2500)
        print("A members:",await A.evaluate("[...document.querySelectorAll('.vm__name')].map(x=>x.textContent.trim())"))
        print("B members:",await B.evaluate("[...document.querySelectorAll('.vm__name')].map(x=>x.textContent.trim())"))
        await A.wait_for_timeout(5000)
        sa=await A.evaluate("GxVoice.stats()"); sb=await B.evaluate("GxVoice.stats()")
        print("A stats:",json.dumps(sa)); print("B stats:",json.dumps(sb))
        # sample B's output energy a few times while A speaks
        mx=0
        for i in range(30):
            r=(await B.evaluate("GxVoice.stats().rms")); mx=max(mx,r); await B.wait_for_timeout(100)
        print("B max output rms:",round(mx,4))
        print("B sees A speaking ring:",await B.evaluate("[...document.querySelectorAll('.vm--speak .vm__name')].map(x=>x.textContent)"))
        await A.screenshot(path="/tmp/v_a.png"); await B.screenshot(path="/tmp/v_b.png")
        # mute from A -> B sees muted icon; B closes panel -> pill visible
        await A.click(".vmic"); await A.wait_for_timeout(500)
        print("B sees A muted:",await B.evaluate("!!document.querySelector('.vm--muted')"))
        await B.click(".vpanel__x"); await B.wait_for_timeout(300)
        print("B pill visible:",await B.evaluate("!document.getElementById('vpill').hidden"),"| header btn on:",await B.evaluate("document.getElementById('voiceBtn').classList.contains('on')"))
        await B.screenshot(path="/tmp/v_b2.png")
        # call persists while opening a game page
        await B.evaluate("location.hash='#/play/drone-warfare'"); await B.wait_for_timeout(1500)
        print("B still in call after opening a game:",await B.evaluate("GxVoice.stats().inCall"))
        await B.click(".vpill__btn--leave"); await B.wait_for_timeout(600)
        print("B left; A members:",await A.evaluate("[...document.querySelectorAll('.vm__name')].map(x=>x.textContent.trim())"))
        await b.close()
asyncio.run(main())
