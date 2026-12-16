import test from 'node:test'
import assert from 'node:assert/strict'
import {shadowScale} from '../src/render/shadows.js'
import {radianceSize} from '../src/render/radiance.js'

test('ultra uses smaller shadow maps and light volumes than ordinary low',()=>{
  assert.equal(shadowScale(false,false),1)
  assert.equal(shadowScale(true,false),.5)
  assert.equal(shadowScale(true,true),.25)
  const low=radianceSize(2048,true,false)
  const ultra=radianceSize(2048,true,true)
  assert.deepEqual(low,[192,240,20])
  assert.deepEqual(ultra,[96,120,12])
  assert(ultra.reduce((a,b)=>a*b) < low.reduce((a,b)=>a*b)/4)
  assert.deepEqual(radianceSize(64,true,true),[64,64,12])
})
