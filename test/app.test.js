import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {hashPassword} from '../lib/account.js'
import fs from 'node:fs'
import {visit,seal,unseal,selectVisits} from '../lib/visits.js'
import {offlineCountry} from '../lib/lookup.js'

process.env.TC_LOCAL='1'
delete process.env.VERCEL
const secret=randomBytes(32).toString('hex')
const username='TestOwner'
process.env.PANEL_USERNAME=username
process.env.PANEL_PASSWORD_HASH=await hashPassword(secret)
process.env.PANEL_SESSION_SECRET=randomBytes(32).toString('hex')
process.env.PANEL_DATA_KEY=randomBytes(32).toString('hex')
const admin=(await import('../api/admin.js')).default
const site=(await import('../api/site.js')).default
const socket={remoteAddress:'192.0.2.7'}
const browser={'sec-fetch-mode':'navigate','sec-fetch-dest':'document','user-agent':'Mozilla/5.0 Chrome/102.0'}
function response() {
  return {headers:{},setHeader(name,value){this.headers[name]=value},end(data){this.body=data}}
}
async function request(body,cookie,origin='http://localhost'){
  const res=response()
  await admin({socket,method:'POST',body,headers:{host:'localhost',origin,cookie,'content-type':'application/json','x-thinkchat':'panel'}},res)
  return {status:res.statusCode,body:JSON.parse(res.body),cookie:res.headers['Set-Cookie']?.split(';')[0]}
}
async function view(doc,extra={}){
  const res=response()
  await site({socket,headers:browser,query:{doc,...extra},method:'GET'},res)
  return res
}
test('navigation heuristics avoid treating every client as human',()=>{
  const record=visit({socket,headers:browser},'/')
  assert.equal(record.kind,'human')
  assert.equal(visit({socket,headers:{...browser,'user-agent':'Googlebot/45.0'}},'/demo').kind,'bot')
  assert.equal(visit({socket,headers:{}},'/privacy').kind,'unknown')
  assert.equal(visit({socket,headers:{'user-agent':'Chrome/101.0'}},'/panel').kind,'unknown')
  assert.equal(visit({socket,headers:{'x-forwarded-for':'127.0.0.1'}},'/').ip,socket.remoteAddress)
  const encrypted=seal(record,secret)
  assert.ok(!encrypted.includes(socket.remoteAddress))
  assert.notEqual(encrypted,seal(record,secret))
  assert.deepEqual(unseal(encrypted,secret),record)
  assert.throws(()=>unseal(encrypted.slice(4),secret))
})
test('retention, filter, masks and pages',()=>{
  const data=Array.from({length:32},()=>visit({socket,headers:browser},'/demo'))
  data.push({...data[0],ip:'2001:db8::1',path:'/'})
  data.push({...data[0],at:new Date(0).toISOString()})
  const r=selectVisits(data,{page:2,kind:'human',path:'/demo'})
  assert.equal(r.stats.all,33)
  assert.equal(r.stats.unique,2)
  assert.equal(r.total,32)
  assert.equal(r.records.length,2)
  assert.equal(r.records[0].ip,'192.0.*.*')
  assert.equal(selectVisits(data,{ip:'2001'}).records[0].ip,'2001:db8:…')
})
test('Vercel country header is used only in deployment, verified and encrypted',()=>{
  const headers={'x-vercel-forwarded-for':'192.0.2.8','x-vercel-ip-country':'jp','cf-ipcountry':'DE'}
  assert.equal(visit({socket,headers},'/').countryCode,'')
  process.env.VERCEL='1'
  try {
    const record=visit({socket,headers},'/')
    assert.equal(record.countryCode,'JP')
    const stored=unseal(seal(record,secret),secret)
    assert.equal(selectVisits([stored],{},()=>assert.fail()).records[0].country,'日本')
    for(const value of ['ZZ','XX','T1','CN,US',undefined,['US'],'<script>']){
      headers['x-vercel-ip-country']=value
      assert.equal(visit({socket,headers},'/').countryCode,'')
    }
  } finally {delete process.env.VERCEL}
})
test('country lookup enriches old visits without altering the original or showing full IPs',()=>{
  const base={at:new Date().toISOString(),path:'/demo',kind:'human',agent:'Chrome'}
  const rows=[{...base,ip:'8.8.8.8'},{...base,ip:'2001:4860:4860::8888'},
    {...base,ip:'192.0.2.1',countryCode:'CN',kind:'bot'},
    {...base,ip:'192.0.2.2'},{...base,ip:'10.0.0.1',at:new Date(0).toISOString()}]
  const list=query=>selectVisits(rows,query,offlineCountry)
  const result=list({country:'US'})
  assert.equal(result.total,2)
  assert.equal(result.stats.all,4)
  assert.equal(result.countries.length,3)
  assert.deepEqual(result.countries[0],{code:'US',name:'美国',count:2})
  assert.ok(result.records.every(r=>r.country==='美国'&&r.countryCode==='US'))
  assert.equal(result.records[0].ip,'8.8.*.*')
  assert.equal(list({country:'US',reveal:true,ip:'2001:'}).records[0].ip,rows[1].ip)
  assert.equal(list({country:'CN',kind:'bot'}).records[0].country,'中国')
  assert.equal(list({country:'CN',kind:'human'}).total,0)
  assert.equal(list({country:'ZZ'}).records[0].country,'未知')
  assert.equal(list({country:'ZZ'}).records[0].countryCode,'')
  assert.equal(rows[0].countryCode,undefined)
})
test('local admin, privacy and maintenance controls',async()=>{
  assert.equal((await view('home')).statusCode,200)
  assert.equal((await request({action:'list',reveal:true})).status,401)
  assert.equal((await request({action:'state',paused:true})).status,401)
  for(const payload of [{key:secret},{password:secret},{username:username.toLowerCase(),password:secret},{username,password:secret+' '}]){
    const denied=await request({action:'login',...payload})
    assert.equal(denied.status,401)
    assert.equal(denied.cookie,undefined)
    assert.equal(denied.body.error,'用户名或密码不正确。')
  }
  const {cookie}=await request({action:'login',username,password:secret})
  process.env.PANEL_USERNAME='rotated'
  assert.equal((await request({action:'snapshot'},cookie)).status,401)
  process.env.PANEL_USERNAME=username
  assert.ok(cookie)
  assert.equal((await request({action:'list'},cookie+'x')).status,401)
  assert.equal((await request({action:'state',paused:true},cookie,'https://example.org')).status,403)
  assert.equal((await request({action:'list'},cookie)).body.records[0].ip,'192.0.*.*')
  assert.equal((await request({action:'list',country:'ZZ'},cookie)).body.countries[0].name,'未知')
  assert.equal((await request({action:'list',reveal:true},cookie)).body.records[0].ip,socket.remoteAddress)
  const shot={file:'native-connect',folder:'ui'}
  assert.equal((await request({action:'state',paused:true},cookie)).body.paused,true)
  for(const page of ['home','privacy','demo'])assert.equal((await view(page)).statusCode,503)
  assert.equal((await view('image',shot)).statusCode,503)
  assert.equal((await view('panel')).statusCode,200)
  assert.equal((await request({action:'state',paused:false},cookie)).body.paused,false)
  assert.equal((await view('demo')).statusCode,200)
  assert.equal((await view('image',shot)).statusCode,200)
  assert.equal((await view('image',{folder:'ui',file:'../index'})).statusCode,404)
  const logout=await request({action:'logout'},cookie)
  assert.equal((await request({action:'list'},logout.cookie)).status,401)
})
test('all slides are local images and the site is silent',async()=>{
  const chapters=JSON.parse(fs.readFileSync('guide.json','utf8'))
  for(const topic of chapters.flatMap(g=>g.topics)){
    assert.equal(topic.steps.length,3)
    for(const image of topic.images){
      assert.match(image.name,/^[a-z0-9-]+$/)
      const data=fs.readFileSync('assets/ui/'+image.name+'.webp')
      assert.equal(data.toString('ascii',8,12),'WEBP')
    }
  }
  for(const file of fs.readdirSync('assets',{recursive:true}))assert.doesNotMatch(file,/\.(mp4|wav|vtt|mov|mp3|exe|msi)$/i)
  for(const doc of ['home','demo'])assert.doesNotMatch((await view(doc)).body,/<(audio|video)|__GUIDE__|\.mp4|\.vtt/i)
})
