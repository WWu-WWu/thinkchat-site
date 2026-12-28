import { cookie, configured, excessive, valid, local } from '../lib/auth.js'
import { verifyAccount } from '../lib/account.js'
import { address, selectVisits } from '../lib/visits.js'
import { offlineCountry } from '../lib/lookup.js'
import { getVisits,isPaused,setPause } from '../lib/storage.js'
import {readFileSync} from 'node:fs'

const chapters=JSON.parse(readFileSync('guide.json','utf8'))
const lessons=Object.fromEntries(chapters.flatMap(ch=>ch.topics.map((t,i)=>[ch.id+'/'+(i+1),ch.title+' · '+t.title])))

export default async function admin(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  res.setHeader('Content-Type','application/json; charset=utf-8')
  const respond=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data))}
  const deny=(status,error)=>respond(status,{error})
  const ok=(data={})=>respond(200,{ok:true,...data})
  if(req.method!=='POST')return deny(405,'仅接受管理页提交。')
  const h=req.headers
  if(h.origin!==(local?'http://':'https://')+h.host || h['x-thinkchat']!=='panel'
    || !/^application\/json(?:;|$)/i.test(h['content-type']||''))return deny(403,'请在本站管理页操作。')
  if(!configured())return deny(503,'管理功能尚未配置。')
  if(Number(h['content-length'])>2048)return deny(413,'请求过长。')
  let data
  try {
    data=typeof req.body==='string'?JSON.parse(req.body):req.body
    if(!data || typeof data!=='object' || Array.isArray(data))throw Error()
  } catch {return deny(400,'请求格式错误。')}
  try {
    if(data.action==='logout') {
      res.setHeader('Set-Cookie',cookie(false))
      return ok()
    }
    if(data.action==='login') {
      if(excessive(address(req)))return deny(429,'尝试次数过多，请稍后再试。')
      if(!await verifyAccount(data,process.env))return deny(401,'用户名或密码不正确。')
      res.setHeader('Set-Cookie',cookie(true))
      return ok()
    }
    if(!valid(req))return deny(401,'请先登录管理页。')
    if(data.action==='state' && typeof data.paused==='boolean') {
      await setPause(data.paused)
      return ok({paused:await isPaused()})
    }
    if(data.action==='list'||data.action==='snapshot') {
      const [paused,{rows,warning,pending}]=await Promise.all([isPaused(),getVisits()])
      return ok({paused,warning,pending,...selectVisits(rows,data,offlineCountry),
        lessons:data.action==='snapshot'?lessons:undefined})
    }
    return deny(400,'未知操作。')
  } catch {
    return deny(503,'暂时无法访问管理数据，请稍后重试。')
  }
}
