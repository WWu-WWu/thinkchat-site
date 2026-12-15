import fs from 'node:fs'
import {waitUntil} from '@vercel/functions'
import {isPaused,saveVisit} from '../lib/storage.js'
import {visit} from '../lib/visits.js'

const pages = new Map([['home',['/','index']],['demo',['/demo','demo']],['privacy',['/privacy','privacy']],['panel',['/panel','panel']]])
const maintenance='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ThinkChat · 暂停访问</title><style>body{font:16px/1.8 system-ui;background:#080e1b;color:#bfcee8;min-height:90vh;display:grid;place-content:center;text-align:center}h1{color:white;margin:0}</style><h1>ThinkChat</h1><p>网站暂时关闭，请稍后再来。</p></html>'
const text = name=>fs.readFileSync(name,'utf8')
export function pageHtml(name) {
  const html=text(name+'.html')
  return name==='demo' ? html.replace('__GUIDE__',()=>JSON.stringify(JSON.parse(text('guide.json'))).replaceAll('<','\\u003c')) : html
}
export default async function site(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Content-Type','text/html; charset=utf-8')
  const end=(code,body='')=>{res.statusCode=code;res.end(req.method==='HEAD'?'':body)}
  if(!['GET','HEAD'].includes(req.method))return end(405)
  const {doc,folder,file}=req.query
  const page=pages.get(doc)
  const media=doc==='image' && ['ui','loops'].includes(folder) && typeof file==='string' && /^[a-z0-9-]{1,75}$/.test(file)
  if(!page && !media)return end(404)
  if(page && req.method==='GET') {
    const write=saveVisit(visit(req,page[0])).catch(()=>console.warn('Visit storage unavailable'))
    if(process.env.VERCEL)waitUntil(write)
    else await write
  }
  if(doc==='panel')res.setHeader('X-Robots-Tag','noindex, nofollow')
  else {
    try {
      if(await isPaused())return end(503,maintenance)
    } catch {
      // Never open a paused site on a storage error.
      console.warn('Site state unavailable')
      return end(503,maintenance)
    }
  }
  if(media) {
    const path='assets/'+folder+'/'+file+'.webp'
    if(!fs.existsSync(path))return end(404)
    res.setHeader('Content-Type','image/webp')
    return end(200,fs.readFileSync(path))
  }
  return end(200,pageHtml(page[1]))
}
