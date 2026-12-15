import { isIP } from 'node:net'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const bots = /Googlebot|Bingbot|Baiduspider|YandexBot|Bytespider|Sogou|DuckDuckBot|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|PerplexityBot|Applebot|facebookexternalhit|Twitterbot|Slackbot|Discordbot|TelegramBot|PetalBot|AhrefsBot|SemrushBot|HeadlessChrome|Lighthouse|crawler|spider|bot\b/i
const browsers = [
  [/MicroMessenger/i,'微信'], [/Edg[AiOS]*\//,'Edge'], [/Firefox|FxiOS/,'Firefox'],
  [/Chrome|CriOS/,'Chrome'], [/Safari/,'Safari']
]
const regions = new Intl.DisplayNames(['zh-CN'],{type:'region',fallback:'none'})
const excluded = new Set(['ZZ','XX','EU','UN','EZ','QO','XA','XB'])
function validCountry(value) {
  if(typeof value!=='string'||!/^[A-Za-z]{2}$/.test(value))return ''
  const code=value.toUpperCase()
  return !excluded.has(code) && regions.of(code) ? code : ''
}
const countryName = code=>code ? regions.of(code) : '未知'

export function address(req) {
  const value = process.env.VERCEL
    ? req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for']
    : req.socket?.remoteAddress
  const ip = String(value || '').split(',')[0].trim()
  return isIP(ip) ? ip : ''
}

export function visit(req,path) {
  const h = req.headers
  const ua = String(h['user-agent'] || '').slice(0,512)
  const bot = ua.match(bots)
  const client = browsers.find(([test]) => test.test(ua))?.[1]
  const browser = client && h['sec-fetch-mode']==='navigate' && h['sec-fetch-dest']==='document'
  const kind = bot ? 'bot' : browser ? 'human' : 'unknown'
  const agent = bot ? bot[0] : client || '其他客户端'
  const countryCode=process.env.VERCEL ? validCountry(h['x-vercel-ip-country']) : ''
  return { at:new Date().toISOString(),ip:address(req),countryCode,path,kind,agent }
}

const reasons = { bot:'请求标识包含爬虫或自动化工具名称', human:'常见浏览器发起的页面导航，自动化工具也能模拟', unknown:'浏览器导航信息不足，无法区分' }
export function mask(ip) {
  if (isIP(ip) === 4) return ip.split('.').slice(0,2).join('.')+'.*.*'
  if (isIP(ip) === 6) return ip.split(':').slice(0,2).join(':')+':…'
  return '未提供'
}

// The random nonce makes parallel writes independent. No readable IPs in object names.
export function seal(record,key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv)
  const data = Buffer.from(JSON.stringify(record))
  return Buffer.concat([iv,cipher.update(data),cipher.final(),cipher.getAuthTag()]).toString('base64url')
}
export function unseal(token,key) {
  const bytes = Buffer.from(token,'base64url')
  const cipher = createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),bytes.subarray(0,12))
  cipher.setAuthTag(bytes.subarray(-16))
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString())
}

export function selectVisits(rows,query,lookup=()=> '') {
  const cutoff = Date.now()-7*86400000
  // Enrich legacy rows only while reading them. Never refresh a stored visit's TTL.
  const resolved=new Map()
  const counts=new Map()
  const all = rows.filter(row => Date.parse(row.at)>cutoff).map(row=>{
    let code=validCountry(row.countryCode)
    if(!code && isIP(row.ip)) {
      if(!resolved.has(row.ip))resolved.set(row.ip,validCountry(lookup(row.ip)))
      code=resolved.get(row.ip)
    }
    counts.set(code,(counts.get(code)||0)+1)
    return {...row,countryCode:code}
  })
  const countries=Array.from(counts,([code,count])=>({code:code||'ZZ',name:countryName(code),count}))
    .sort((a,b)=>b.count-a.count || a.code.localeCompare(b.code))
  const stats = {all:all.length,human:0,bot:0,unknown:0,unique:new Set(all.map(r=>r.ip).filter(Boolean)).size}
  for (const row of all) stats[row.kind]++
  const ip = String(query.ip || '').slice(0,45).trim().toLowerCase()
  const filtered = all.filter(row => (!query.kind || row.kind===query.kind)
    && (!query.country || (row.countryCode||'ZZ')===query.country)
    && (!query.path || row.path===query.path) && row.ip.toLowerCase().includes(ip))
    .sort((a,b) => b.at.localeCompare(a.at))
  const total=filtered.length, pageSize=30
  const page = Math.min(Math.max(1,Math.trunc(Number(query.page))||1),Math.max(1,Math.ceil(total/pageSize)))
  const records = filtered.slice((page-1)*pageSize,page*pageSize).map(row=>({
    ...row, country:countryName(row.countryCode),
    ip:query.reveal===true ? row.ip || '未提供' : mask(row.ip),reason:reasons[row.kind]
  }))
  return {total,stats,countries,page,pageSize,records}
}
