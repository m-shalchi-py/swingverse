// End-to-end smoke test of the deployed portal and its encrypted scene endpoint.
import {spawn} from 'node:child_process'
import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:3219'
const server=spawn(process.execPath,['server.js'],{cwd:'portal',env:{...process.env,PORT:'3219'},stdio:'ignore'})
let browser
try {
  let online=false
  for(let i=0;i<100;i++){
    try { if((await fetch(base+'/healthz')).ok) {online=true;break} } catch {}
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  assert(online,'Portal server did not start')
  const executablePath=['/usr/bin/google-chrome','/usr/bin/chromium-browser','/usr/bin/chromium'].find(existsSync)
  assert(executablePath,'No Chromium executable found')
  browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--disable-dev-shm-usage']})
  const page=await browser.newPage({viewport:{width:1000,height:700}})
  const errors=[], requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>requests.push(new URL(req.url()).pathname))
  await page.goto(base+'/#/play/swingverse',{waitUntil:'domcontentloaded'})
  const frame=page.frameLocator('#gframe')
  await frame.locator('#portal-quality').waitFor({timeout:30000})
  assert.equal(await frame.locator('input[name="profile"]').count(),5)
  const font = await frame.locator('#portal-quality').evaluate(async el => {
    await document.fonts.load('16px BarkhatVazir')
    return {family:getComputedStyle(el).fontFamily, loaded:document.fonts.check('16px BarkhatVazir')}
  })
  assert.match(font.family,/BarkhatVazir/)
  assert(font.loaded,'Portal font failed to load')
  assert.equal(requests.filter(p=>p.includes('/games/swingverse/scene/') || /\/games\/swingverse\/assets\/.*\.js$/.test(p)).length,0,'Game loaded before the selection')
  await frame.locator('input[value="ultra"]').check()
  await frame.locator('#pq-form button').click()
  await frame.locator('#portal-quality').waitFor({state:'detached'})
  await frame.locator('#dawn').waitFor({timeout:30000})
  await frame.locator('#dawn.ready, #dawn.error').waitFor({state:'attached',timeout:180000})
  const failed=await frame.locator('#dawn.error').count()
  const message=await frame.locator('#dawn-message').textContent()
  assert(!failed,'Game failed: '+message+'; '+errors.join('; '))
  assert.equal(await frame.locator('#dawn-progress').getAttribute('aria-valuenow'),'100')
  await frame.locator('#scene').click({position:{x:100,y:100},timeout:30000})
  await page.keyboard.down('w')
  await page.waitForTimeout(5000)
  await page.keyboard.up('w')
  assert.equal(await frame.locator('#dawn.error').count(),0,'Game crashed after movement')
  assert.equal(errors.length,0,'Browser errors: '+errors.join('; '))
  console.log('Portal font loaded and ultra game survived movement in Chromium')
} finally {
  await browser?.close()
  server.kill()
}
