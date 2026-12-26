import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const script = readFileSync(new URL('../interest.js',import.meta.url), 'utf8')
test('foreground tabs react to a pause without generating traffic events',async()=>{
  const document=new EventTarget(), window=new EventTarget()
  const fetches=[]
  let tick, count=0, status=200
  document.querySelector=()=>null
  document.documentElement={hidden:false}
  runInNewContext(script, {
    window,document,navigator:{onLine:true},AbortSignal,
    setInterval(fn,ms){assert.equal(ms,25000);tick=fn},
    location:{reload(){count++}},
    async fetch(path,opts){fetches.push([path,opts.method,opts.cache]);return {status}}
  })
  await tick()
  assert.equal(count,0)
  assert.deepEqual(fetches,[['/','HEAD','no-store']])
  status=503
  document.hidden=true
  await tick()
  assert.equal(fetches.length,1)
  document.hidden=false
  document.dispatchEvent(new Event('visibilitychange'))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(count,1)
  assert.equal(document.documentElement.hidden,true)
})
