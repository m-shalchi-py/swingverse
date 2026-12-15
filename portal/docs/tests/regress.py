import asyncio, json
from playwright.async_api import async_playwright
URL="http://localhost:8250"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
        ctx=lambda: b.new_context(viewport={"width":1280,"height":800},permissions=["microphone"])
        errs=[]
        A=await (await ctx()).new_page(); B=await (await ctx()).new_page()
        for pg in (A,B): pg.on("pageerror",lambda e: errs.append(str(e)))
        for pg in (A,B): await pg.goto(URL+"/"); await pg.wait_for_timeout(1800)
        print("home: games",await A.evaluate("games.length"),"| errbox",await A.evaluate("document.getElementById('__errbox')?.textContent"))
        # relay (game online transport)
        await A.goto(URL+"/games/drone-warfare/"); await B.goto(URL+"/games/drone-warfare/"); await A.wait_for_timeout(800)
        r=await A.evaluate("""()=>new Promise(res=>{const p=new window.__RelayPeer('regress-host');p.on('open',()=>res('host open'));p.on('connection',c=>c.on('data',d=>c.send({echo:d})));window.hp=p})""")
        r2=await B.evaluate("""()=>new Promise(res=>{const p=new window.__RelayPeer();p.on('open',()=>{const c=p.connect('regress-host');c.on('open',()=>c.send({n:42}));c.on('data',d=>res(JSON.stringify(d)))})})""")
        print("relay:",r,"->",r2)
        # chat
        await A.goto(URL+"/#/chat"); await B.goto(URL+"/#/chat"); await A.wait_for_timeout(1200)
        for pg,n in ((A,"علی"),(B,"سارا")):
            await pg.fill("#chatNick",n); await pg.click(".chat__join button[type=submit]"); await pg.wait_for_timeout(600)
        await A.fill(".chat__form input","سلام"); await A.press(".chat__form input","Enter"); await B.wait_for_timeout(900)
        print("chat B got:",await B.evaluate("[...document.querySelectorAll('.msg__text')].map(x=>x.textContent)"))
        # voice while in chat
        await A.click("#voiceBtn"); await A.fill("#vName","علی"); await A.fill("#vCode","REG12"); await A.click(".vjoin"); await A.wait_for_timeout(1500)
        await B.click("#voiceBtn"); await B.fill("#vName","سارا"); await B.fill("#vCode","REG12"); await B.click(".vjoin"); await B.wait_for_timeout(3500)
        sa=await A.evaluate("GxVoice.stats()"); sb=await B.evaluate("GxVoice.stats()")
        print("voice A recv>20:",sa["recv"]>20,"| B recv>20:",sb["recv"]>20,"| members:",sa["members"],sb["members"])
        print("errors:",errs)
        await b.close()
asyncio.run(main())
