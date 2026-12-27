// Smoke-test the packaged portal, its remaining games and the removed endpoint.
import {spawn} from 'node:child_process'
import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:3219'
const server=spawn(process.execPath,['server.js'],{cwd:'portal',env:{...process.env,PORT:'3219'},stdio:'ignore'})
let browser
try {
  let online=false
  for(let i=0;i<100;i++) { try { if((await fetch(base+'/healthz')).ok){online=true;break} } catch {} await new Promise(r=>setTimeout(r,100)) }
  assert(online,'Portal did not start')
  assert.equal((await fetch(base+'/games/swingverse/index.html')).status,404)
  assert.equal((await fetch(base+'/games/swingverse/scene/0123456789abcdef-0')).status,404)
  assert.equal((await fetch(base+'/room/healthz')).status,200)
  for(const id of ['origami-ops','uno-game','hormuz-sentinel','air-defense','drone-warfare','tankonline','russian-roulette']) assert.equal((await fetch(base+'/games/'+id+'/index.html')).status,200,id)
  const executablePath=['/usr/bin/google-chrome','/usr/bin/chromium-browser','/usr/bin/chromium'].find(existsSync)
  assert(executablePath,'No Chromium executable found')
  browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--disable-dev-shm-usage']})
  const page=await browser.newPage({viewport:{width:1000,height:700}}), errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.locator('.card[data-id="uno-game"]').first().waitFor({timeout:30000})
  assert.equal(await page.locator('.card[data-id="swingverse"]').count(),0)
  const ids=await page.evaluate(()=>games.map(g=>g.id))
  assert(!ids.includes('swingverse'))
  await page.evaluate(()=>location.hash='#/play/uno-game')
  await page.locator('#gframe').waitFor({state:'visible'})
  assert.match(await page.locator('#gframe').getAttribute('src'),/uno-game/)
  assert.deepEqual(errors,[])
  console.log('Portal catalogue, UNO player and Origami server passed; removed game returns 404')
} finally { await browser?.close(); server.kill() }
