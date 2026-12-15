// Calculations are scoped to the administrator's in-memory snapshot.
export const ranges = {
  '1h':  [3600000,300000],
  '24h': [86400000,3600000],
  '7d':  [604800000,21600000]
}
export const kinds = {human:'疑似真人',bot:'疑似爬虫',unknown:'未确定'}
export const paths = {'/':'首页','/demo':'实机教程','/panel':'管理后台','/privacy':'隐私说明'}
export const fields = {country:'国家 / 地区',source:'来源网站',path:'访问页面',device:'设备',os:'操作系统',agent:'浏览器与爬虫',language:'首选语言',group:'高频 IP',status:'响应状态',lesson:'教程兴趣',kind:'访问分类',event:'操作'}
export const notCaptured='未采集'
export const label = (key,value,titles) => {
  if (key==='path') return paths[value] || value
  if (key==='kind') return kinds[value] || value
  if (key==='event') return value==='download' ? '打开下载中心' : '主动查看教程'
  if (key==='lesson') return titles[value] || value
  if (key==='status') return value==='200'?'200 · 已提供页面':value==='503'?'503 · 暂停服务':value
  return value
}
export function option(record,key){
  if(key==='group')return record.group ? String(record.group) : ''
  if(key==='lesson')return record.lessons || []
  if(key==='event')return record.download?'download':record.lessons?.length?'lessons':''
  return String(record[key] || notCaptured)
}
export function matches(record,filters){
  return Object.entries(filters).every(([key,value])=>{
    const candidate=option(record,key)
    return !value || (Array.isArray(candidate) ? candidate.includes(value) : candidate===value)
  })
}
export function rank(records,key,titles={}){
  const grouped=new Map()
  for(const row of records){
    for(const value of [option(row,key)].flat()){
      if(!value)continue
      let item=grouped.get(value)
      if(!item) {
        const name=key==='group'?row.ip:label(key,value,titles)
        item={value,name,count:0,group:row.group,country:row.country}
        grouped.set(value,item)
      }
      item.count++
    }
  }
  return Array.from(grouped.values()).sort((a,b)=>b.count-a.count)
}
export function summarize(rows,now,period='7d',filters={},publicOnly=false) {
  const [duration,interval]=ranges[period]
  const start=now-duration
  const shift=new Date(now).getTimezoneOffset()*60000
  const base=Math.floor((start-shift)/interval)*interval+shift
  const buckets=[]
  for(let t=base;t<=now;t+=interval){
    buckets.push({start:Math.max(start,t),end:Math.min(t+interval,now+1),all:0,human:0,bot:0,unknown:0})
  }
  const population=rows.filter(r=>r.ms>=start&&r.ms<=now&&(!publicOnly||r.path!=='/panel'))
  const records=population.filter(r=>matches(r,filters))
  const stats={all:records.length,human:0,bot:0,unknown:0,countries:0,unique:0,recent:0,opened:0,read:0,home:0,demo:0}
  const countries=new Set(),ips=new Set(),recent=new Set()
  for(const row of records){
    const bucket=buckets[Math.floor((row.ms-base)/interval)]
    stats[row.kind]++
    bucket[row.kind]++
    bucket.all++
    if(row.group) {
      ips.add(row.group)
      if(row.ms>=now-300000)recent.add(row.group)
    }
    if(row.countryCode) countries.add(row.countryCode)
    if(row.measured&&row.path==='/')stats.home++
    if(row.measured&&row.path==='/demo')stats.demo++
    if(row.download)stats.opened++
    if(row.lessons?.length)stats.read++
  }
  stats.unique=ips.size
  stats.recent=recent.size
  stats.countries=countries.size
  return {population,records,buckets,stats}
}
export function csv(records,titles){
  // Keep spreadsheet formulas inert, also for header-derived text.
  const quote=v=>{
    let s=String(v??'').replace(/[\r\n\t]/g,' ')
    if(/^\s*[=+@-]/.test(s))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }
  const lines=[['时间 (UTC)','IP','国家/地区','页面','分类','浏览器或爬虫','来源网站','设备','系统','语言','HTTP 状态','打开下载中心','主动查看的教程','判断依据']]
  for(const r of records)lines.push([r.at,r.ip,r.country,r.path,kinds[r.kind],r.agent,...['source','device','os','language','status'].map(k=>option(r,k)),
    r.measured&&r.path==='/'?(r.download?'已记录':'无记录'):'',r.lessons.map(id=>titles[id]||id).join(' / '),r.reason])
  return '\ufeff'+lines.map(row=>row.map(quote).join(',')).join('\r\n')
}
