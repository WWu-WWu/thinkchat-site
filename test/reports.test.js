import {test} from 'node:test'
import assert from 'node:assert/strict'
import {summarize,rank,csv} from '../reports.js'
import {selectVisits} from '../lib/visits.js'

const now=Date.UTC(2026,11,15,8,12,10)
const iso=offset=>new Date(now-offset).toISOString()
const first={at:iso(5000),ip:'192.0.2.1',agent:'Chrome',countryCode:'CN',kind:'human',path:'/',status:200,pageId:'sample'}
const tutorial={...first,at:iso(6000),path:'/demo',pageId:'lesson'}
const legacy={at:iso(600000),ip:'192.0.2.2',countryCode:'JP',kind:'bot',path:'/panel',agent:'Googlebot'}
const download={event:'download',at:iso(1000),pageId:'sample'}
const rows=[first,tutorial,legacy,download,download,
  {event:'lessons',at:iso(0),pageId:'lesson',lessons:['visual/2','novel/3']},
  {event:'download',at:iso(20),pageId:'orphan'}, {...first,at:iso(8*86400000)}]
function snapshot(data=rows,opts={}){
  return selectVisits(data,{action:'snapshot',...opts},undefined,now).records.map(row=>({...row,ms:Date.parse(row.at)}))
}
test('supplemental events bind to their own pages, never inflate views or expose credentials',()=>{
  const records=snapshot()
  assert.equal(records.length,3)
  assert.equal(records[0].download,true)
  assert.deepEqual(records[1].lessons,['visual/2','novel/3'])
  assert.equal(records[2].measured,false)
  assert.ok(records.every(r=>!('pageId' in r)))
  assert.equal(records[0].group,records[1].group)
  assert.notEqual(records[0].group,records[2].group)
  assert.equal(records[0].ip,records[2].ip)
  assert.equal(snapshot(rows,{reveal:true})[0].masked,records[0].ip)
  assert.equal(snapshot(rows,{ip:'192.0.2.1'}).length,2)
  assert.equal(snapshot([{...first,status:503},download])[0].download,false)
})
test('all charts, grouped addresses and time selection reflect the same filters',()=>{
  const records=snapshot()
  const {stats,buckets}=summarize(records,now)
  assert.deepEqual(stats,{all:3,human:2,bot:1,unknown:0,countries:2,unique:2,recent:1,home:1,demo:1,opened:1,read:1})
  assert.equal(buckets.reduce((s,b)=>s+b.all,0),stats.all)
  assert.equal(summarize(records,now,'24h',{},true).stats.all,2)
  assert.equal(summarize(records,now,'1h',{event:'download',country:'中国'}).stats.all,1)
  assert.equal(summarize(records,now,'1h',{lesson:'visual/2'}).stats.demo,1)
  assert.equal(rank(records,'group').length,2)
  assert.equal(rank(records,'lesson').length,2)
  assert.equal(rank(records,'source')[0].name,'未采集')
  assert.equal(summarize([],now).stats.all,0)
})
test('boundaries are disjoint and include the most recent millisecond',()=>{
  for(const period of ['1h','24h','7d']){
    const {buckets}=summarize([],now,period)
    const records=buckets.flatMap(b=>[b.start,b.end-1]).map(ms=>({ms,kind:'human'}))
    const report=summarize(records,now,period)
    assert.ok(report.buckets.every(b=>b.all===2))
  }
})
test('CSV preserves default masking, quoting and formula protection',()=>{
  const body=csv(snapshot([{...first,source:'=unsafe',agent:'abc,"z"'}]),{})
  assert.ok(body.startsWith('\ufeff'))
  assert.match(body,/'=unsafe/)
  assert.ok(body.includes('abc,""z""'))
  assert.ok(!body.includes('192.0.2.1'))
  assert.ok(body.includes('192.0.*.*'))
})
