import {summarize, rank, option, label, kinds, paths, fields, csv} from './reports.js'

const el=id=>document.getElementById(id)
const number=n=>n.toLocaleString('zh-CN')
const stamp=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
const format=ms=>stamp.format(ms)
const short=ms=>new Date(ms).toLocaleTimeString('zh-CN',{hourCycle:'h23'})
function node(tag,text,cls){
  const item=document.createElement(tag)
  if(text!=null)item.textContent=text
  if(cls)item.className=cls
  return item
}
function button(text,cls,click){
  const b=node('button',text,cls)
  b.type='button'
  b.onclick=click
  return b
}
const groups={audience:['country','group','language'],pages:['path','source','lesson','status'],clients:['device','os','agent']}
const views={audience:'country',pages:'path',clients:'device'}
const first=['country','kind','path']
const pageSize=30
let busy=false,paused=null,snapshot=null,report=null,filters={},period='7d',page=1,segment=null,visible=[],expanded=new Set()
async function send(payload){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),30000)
  try{
    const response=await fetch('/api/admin',{
      method:'POST',mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json','X-ThinkChat':'panel'},
      body:JSON.stringify(payload),signal:controller.signal
    })
    const data=await response.json().catch(()=>null)
    if(!response.ok||data?.ok!==true){
      const error=new Error(data?.error||'服务器未能处理请求，请稍后再试。')
      error.status=response.status
      throw error
    }
    return data
  }catch(error){
    if(error.status)throw error
    throw new Error('连接超时或网络不可用，请检查网络后重试。')
  }finally{clearTimeout(timer)}
}
function setState(value){
  paused=value
  el('status').className='state '+(value===null?'':value?'paused':'online')
  el('status').textContent=value===null?'状态待确认':value?'已暂停':'运行中'
  el('change-label').textContent=value===null?'网站状态':value?'恢复网站':'暂停网站'
  el('change').className=value?'primary':'warning'
  el('pause').toggleAttribute('hidden',value!==false)
  el('play').toggleAttribute('hidden',value!==true)
}
function controls(){
  for(const c of document.querySelectorAll('button,input,select'))c.disabled=busy
  el('change').disabled=busy||paused===null
  el('prev').disabled=busy||page<=1
  el('next').disabled=busy||page*pageSize>=visible.length
  el('export').disabled=busy||!visible.length
  el('panel').setAttribute('aria-busy',String(busy))
  el('login').setAttribute('aria-busy',String(busy))
}
function clearSensitive(){
  el('details').close()
  el('detail-body').replaceChildren()
  if(!snapshot)return
  for(const r of snapshot.records)r.ip=r.masked
  snapshot.reveal=false
}
function revealPassword(show) {
  el('password').type = show ? 'text' : 'password'
  el('reveal-password').setAttribute('aria-pressed', String(show))
}
el('reveal-password').onclick = () => revealPassword(el('password').type === 'password')
document.addEventListener('visibilitychange', () => {
  if (document.hidden) revealPassword(false)
})
function loginScreen(message=''){
  el('dialog').close()
  clearSensitive()
  snapshot=null
  report=null
  visible=[]
  filters={}
  segment=null
  page=1
  expanded.clear()
  el('panel').hidden=el('logout').hidden=el('initial').hidden=el('jump').hidden=true
  el('gate').hidden=false
  revealPassword(false)
  el('password').value=''
  if(!message)el('username').value=''
  el('filters').reset()
  el('public').checked=false
  el('country').length=1
  for(const id of ['trend','events','chips','rows','scope','count','notice','updated','country-total',...Object.keys(groups)])el(id).replaceChildren()
  for(const stat of document.querySelectorAll('.metrics strong'))stat.textContent='—'
  el('login-error').textContent=message
  setState(null)
}
async function run(task,job){
  if(busy)return
  busy=true
  controls()
  el('login-error').textContent=el('notice').textContent=''
  try{await job()}catch(error){
    if(error.status===401||!snapshot){
      loginScreen(error.status===401&&task==='initial'?'':error.message)
    }else{
      if(task==='state')setState(null)
      el('notice').textContent=error.message+' 请刷新以确认最新状态。'
    }
  }finally{
    busy=false
    controls()
    if(!el('gate').hidden)el(el('username').value?'password':'username').focus({preventScroll:true})
  }
}
async function load({ip=snapshot?.ip||'',reveal=snapshot?.reveal||false}={}){
  const query={action:'snapshot',ip,reveal}
  const data=await send(query)
  const records=data.records
  if(!Array.isArray(records)||!Number.isFinite(data.now)||!data.pageSize)throw new Error('无法读取统计数据。')
  for(let p=2;p<=Math.ceil(data.total/data.pageSize);p++){
    const more=await send({...query,page:p,until:data.now})
    records.push(...more.records)
    data.warning ||= more.warning
    data.pending ||= more.pending
  }
  for(const r of records)r.ms=Date.parse(r.at)
  const match=filters.group && snapshot?.records.find(r=>String(r.group)===filters.group)
  // Ordinals can change on refresh. Restore an active IP selection only with a matching visit.
  const same=match&&records.find(r=>r.at===match.at&&r.masked===match.masked&&r.path===match.path&&r.agent===match.agent)
  snapshot={now:data.now,records,titles:data.lessons||{},ip,reveal}
  delete filters.group
  if(same)filters.group=String(same.group)
  setState(data.paused)
  el('gate').hidden=el('initial').hidden=true
  el('logout').hidden=el('panel').hidden=el('jump').hidden=false
  el('updated').textContent='更新于 '+short(data.now)
  el('notice').textContent=data.warning?'部分记录暂时无法读取，统计可能不完整。请稍后刷新。':data.pending?'仍有新记录正在归档，刷新可继续加载。':''
  el('ip').value=ip
  page=1
  render()
}
function choose(key,value){
  if(filters[key]===value||!value)delete filters[key]
  else filters[key]=value
  if(filters.path==='/panel')el('public').checked=false
  page=1
  render()
}
function render(){
  if(!snapshot)return
  const {records,now,reveal}=snapshot
  report=summarize(records,now,period,filters,el('public').checked)
  segment=null
  el('reveal').setAttribute('aria-pressed',String(reveal))
  el('reveal-label').textContent=reveal?'隐藏完整 IP':'显示完整 IP'
  el('slash').toggleAttribute('hidden',reveal)
  for(const b of el('ranges').children)b.setAttribute('aria-pressed',String(b.dataset.range===period))
  el('scope').textContent=format(report.buckets[0].start)+' – '+format(now)
  const select=el('country')
  select.length=1
  for(const {name,count,value} of rank(report.population,'country'))select.add(new Option(name+'（'+number(count)+'）',value))
  if(filters.country&&![...select.options].some(o=>o.value===filters.country))select.add(new Option(filters.country+'（0）',filters.country))
  for(const key of first)el(key).value=filters[key]||''
  el('chips').replaceChildren()
  for(const [key,value] of Object.entries(filters)){
    const name=key==='group'?'同一 IP':fields[key]+' · '+label(key,value,snapshot.titles)
    el('chips').append(button(name+' ×','chip',()=>choose(key,'')))
  }
  for(const id of ['all','unique','recent','human','bot','unknown'])el(id).textContent=number(report.stats[id])
  el('country-total').textContent=number(report.stats.countries)+' 个已识别的国家或地区'
  el('interval').textContent=({'1h':'每 5 分钟','24h':'每小时','7d':'每 6 小时'})[period]+' · 请求数'
  window.drawTrend(el('trend'),report.buckets,b=>{segment=b;page=1;renderTable()})
  el('events').replaceChildren()
  for(const [value,title,num,base,unit] of [
    ['download','打开下载中心',report.stats.opened,report.stats.home,'首页请求'],
    ['lessons','主动查看教程',report.stats.read,report.stats.demo,'教程请求']
  ]){
    const action=button('','event',()=>choose('event',value))
    action.setAttribute('aria-pressed',String(filters.event===value))
    const top=node('span',null,'line')
    top.append(node('span',title+' ↗'),node('strong',base?(100*num/base).toFixed(1)+'%':'—'))
    const track=node('span',null,'track'),bar=node('i')
    bar.style.width=(base?100*num/base:0)+'%'
    track.append(bar)
    action.append(top,track,node('small',base?number(num)+' / '+number(base)+' 次'+unit:'暂无可统计的'+unit))
    el('events').append(action)
  }
  for(const area of Object.keys(groups))renderRanking(area)
  renderTable()
}
function renderRanking(area){
  const host=el(area),key=views[area]
  const select=node('select')
  select.setAttribute('aria-label',({audience:'地域与 IP',pages:'页面与来源',clients:'设备与客户端'})[area])
  for(const name of groups[area])select.add(new Option(fields[name],name))
  select.value=key
  select.onchange=()=>{
    views[area]=select.value
    expanded.delete(area)
    renderRanking(area)
    host.querySelector('select').focus({preventScroll:true})
  }
  const data=rank(report.records,key,snapshot.titles)
  const head=node('div',null,'line')
  head.append(select,node('span',key==='lesson'?'涉及请求':'请求数 / 占比'))
  const list=node('div',null,'ranklist')
  if(!data.length)list.append(node('p',key==='lesson'?'当前范围暂无主动查看的教程。':'当前范围暂无记录。','muted'))
  for(const item of expanded.has(area)?data:data.slice(0,5)){
    const row=button('','rank',()=>choose(key,item.value))
    row.setAttribute('aria-pressed',String(filters[key]===item.value))
    const percent=item.count/report.records.length*100
    const fill=node('i')
    fill.style.width=percent+'%'
    let name=item.name
    if(key==='group')name+=' · '+item.country+' #'+item.value
    row.title=name
    row.append(fill,node('span',name),node('b',number(item.count)))
    if(key!=='lesson')row.append(node('small',percent.toFixed(1)+'%'))
    list.append(row)
  }
  host.replaceChildren(head,list)
  if(data.length>5)host.append(button(expanded.has(area)?'收起':'查看全部 '+data.length+' 项','text-button more',()=>{
    if(expanded.has(area))expanded.delete(area)
    else expanded.add(area)
    renderRanking(area)
  }))
}
function cell(row,name,value,cls){
  const td=row.insertCell()
  td.dataset.label=name
  if(value instanceof Node)td.append(value)
  else td.textContent=value
  if(cls)td.className=cls
  return td
}
function describe(r){
  return r.download?'打开下载中心':r.lessons.length?'主动查看 '+r.lessons.length+' 节':r.status===503?'503 暂停访问':''
}
function recordRow(r){
  const row=node('tr')
  cell(row,'本地时间',format(r.ms),'stamp')
  const addr=r.group?button(r.ip,'addr',()=>details(r)):r.ip
  cell(row,'IP 地址',addr,'address')
  cell(row,'国家 / 地区',r.country)
  cell(row,'分类',node('span',kinds[r.kind],r.kind))
  const path=cell(row,'页面与操作',paths[r.path]||r.path)
  if(describe(r))path.append(node('small',describe(r)))
  cell(row,'来源网站',option(r,'source'))
  const agent=cell(row,'客户端',r.agent)
  agent.append(node('small',[r.os,r.device].filter(Boolean).join(' · ')||'系统未采集'))
  const info=button('查看','text-button',()=>details(r))
  info.setAttribute('aria-label','查看 '+format(r.ms)+' 的请求详情')
  cell(row,'详情',info)
  return row
}
function renderTable(){
  visible=segment?report.records.filter(r=>r.ms>=segment.start&&r.ms<segment.end):report.records
  const pages=Math.max(1,Math.ceil(visible.length/pageSize))
  page=Math.min(page,pages)
  el('rows').replaceChildren(...visible.slice((page-1)*pageSize,page*pageSize).map(recordRow))
  el('empty').hidden=!!visible.length
  el('empty').textContent='这个时段或条件下没有记录，试试扩大时间范围或重置筛选。'
  el('count').textContent=number(visible.length)+' 条'
  el('page-num').textContent=page+' / '+pages
  el('zoom-row').hidden=!segment
  el('zoom-label').textContent=segment?format(segment.start)+' – '+format(segment.end):''
  el('bucket-link').textContent=segment?'查看选中的 '+visible.length+' 条记录 ↓':'点柱形查看时段明细 ↓'
  controls()
}
function details(r){
  const body=el('detail-body')
  const related=r.group?report.population.filter(v=>v.group===r.group):[r]
  const dl=node('dl')
  for(const [key,val] of [['本地时间',format(r.ms)],['网络出口',r.ip+' · '+r.country],['请求页面',r.path],['响应状态',label('status',option(r,'status'))],['来源网站',option(r,'source')],['浏览器或爬虫',r.agent],['设备与系统',option(r,'device')+' · '+option(r,'os')],['首选语言',option(r,'language')],['判断依据',kinds[r.kind]+' · '+r.reason],['产品操作',describe(r)||'无操作记录']]){
    dl.append(node('dt',key),node('dd',val))
  }
  for(const id of r.lessons)dl.append(node('dt','教程'),node('dd',snapshot.titles[id]||id))
  body.replaceChildren(dl)
  if(r.group){
    body.append(node('h3','同一 IP 在本时段的 '+related.length+' 次请求'),node('p','按时间从新到旧排列。仅按出口 IP 归组，可能来自不同的人或程序。'))
    const history=node('ol')
    for(const v of related){
      const line=node('li',null,v===r?'current':'')
      line.append(node('time',format(v.ms)),node('span',(paths[v.path]||v.path)+' · '+v.agent+' '+describe(v)))
      history.append(line)
    }
    body.append(history)
  }
  el('details').showModal()
  el('details').scrollTop=0
}
function reset(){
  filters={}
  page=1
  el('public').checked=false
  el('filters').reset()
  expanded.clear()
  if(snapshot.ip)return run('filter',()=>load({ip:''}))
  render()
}
el('login').onsubmit=e=>{
  e.preventDefault()
  const username=el('username').value, password=el('password').value
  revealPassword(false)
  run('login',async()=>{
    await send({action:'login',username,password})
    el('login').reset()
    await load()
  })
}
el('logout').onclick=()=>run('logout',async()=>{
  loginScreen()
  await send({action:'logout'})
})
el('refresh').onclick=()=>run('refresh',()=>load())
el('change').onclick=()=>{
  el('confirm-title').textContent=paused?'恢复网站访问？':'暂停网站访问？'
  el('confirm-info').textContent=paused?'访客可以重新访问官网，管理页保持可用。':'公开页面及教程图片将暂停提供。你仍可从 /panel 恢复访问。'
  el('confirm').textContent=paused?'确认恢复':'确认暂停'
  el('confirm').className=paused?'primary':'warning'
  el('dialog').showModal()
}
el('cancel').onclick=()=>el('dialog').close()
el('confirm').onclick=()=>{
  el('dialog').close()
  if(paused===null)return
  run('state',async()=>{const data=await send({action:'state',paused:!paused});setState(data.paused)})
}
el('details').onclose=()=>el('detail-body').replaceChildren()
el('close-detail').onclick=()=>el('details').close()
el('reveal').onclick=()=>{
  if(snapshot.reveal){clearSensitive();render();return}
  run('reveal',()=>load({reveal:true}))
}
el('filters').onsubmit=e=>{
  e.preventDefault()
  for(const k of first){
    const value=el(k).value
    if(value)filters[k]=value
    else delete filters[k]
  }
  if(filters.path==='/panel')el('public').checked=false
  const ip=el('ip').value.trim()
  page=1
  if(snapshot.ip!==ip)run('filter',()=>load({ip}))
  else render()
}
el('public').onchange=()=>{
  if(filters.path==='/panel')delete filters.path
  page=1
  render()
}
el('clear').onclick=reset
el('zoom-clear').onclick=()=>{page=1;render()}
el('ranges').onclick=e=>{
  if(!e.target.dataset.range||busy)return
  period=e.target.dataset.range
  page=1
  render()
}
for(const [name,delta] of [['prev',-1],['next',1]])el(name).onclick=()=>{
  page+=delta
  renderTable()
  el('records-title').focus()
}
el('export').onclick=()=>{
  if(!visible.length)return
  if(snapshot.reveal&&!confirm('此 CSV 将包含完整 IP 地址。确认导出到本机？'))return
  const a=node('a')
  a.href=URL.createObjectURL(new Blob([csv(visible,snapshot.titles)],{type:'text/csv;charset=utf-8'}))
  a.download='thinkchat-'+period+'-'+(snapshot.reveal?'full':'masked')+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
window.addEventListener('pagehide',()=>loginScreen())
window.addEventListener('pageshow',e=>{if(e.persisted)run('initial',()=>load())})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&snapshot?.reveal){clearSensitive();render()}
})
run('initial',()=>load())
