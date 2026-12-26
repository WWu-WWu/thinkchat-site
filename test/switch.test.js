import { test } from 'node:test'
import assert from 'node:assert/strict'
import {createHash, randomBytes} from 'node:crypto'
import {switchHandler} from '../lib/switch.js'
test('authorized availability only, confirm readback and fail closed',async()=>{
  const key=randomBytes(32).toString('hex')
  process.env.SWITCH_KEY_HASH=createHash('sha256').update(key).digest('hex')
  let paused=false
  const handler=switchHandler(()=>paused, value=>paused=value)
  const call=(action,auth=key,headers={},h=handler)=>h(new Request('https://test.invalid/api/switch',{
    method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json',...headers},
    body:JSON.stringify({action})}))
  assert.equal((await call('pause','no')).status,401)
  assert.equal((await call('pause',key,{origin:'https://test.invalid'})).status,403)
  assert.equal((await call('snapshot')).status,400)
  assert.equal(paused,false)
  for(const action of ['read','pause','pause','resume']) {
    assert.deepEqual(await (await call(action)).json(), {paused:action==='pause'})
  }
  assert.equal((await call('pause',key,{},switchHandler(()=>false,()=>{}))).status,409)
  assert.equal((await call('read',key,{},switchHandler(()=>{throw Error()},()=>{}))).status,503)
})