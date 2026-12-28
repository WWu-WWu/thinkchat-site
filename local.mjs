import http from 'node:http'
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {hashPassword} from './lib/account.js'
if(process.env.VERCEL)throw Error('Local use only')
process.env.TC_LOCAL='1'
process.env.PANEL_USERNAME=process.env.TC_TEST_USER || 'admin'
process.env.PANEL_PASSWORD_HASH=await hashPassword(process.env.TC_TEST_LOGIN || randomBytes(24).toString('hex'))
process.env.PANEL_SESSION_SECRET=randomBytes(32).toString('hex')
process.env.PANEL_DATA_KEY=randomBytes(32).toString('hex')
await import('./build.mjs')
const site=(await import('./api/site.js')).default
const admin=(await import('./api/admin.js')).default
const interest=(await import('./api/interest.js')).default
const config=JSON.parse(fs.readFileSync('vercel.json','utf8'))
const port=Number(process.env.PORT || 4173)
http.createServer(async(req,res)=>{
  for(const {key,value} of config.headers[0].headers)res.setHeader(key,value)
  const {pathname}=new URL(req.url,'http://localhost')
  if(pathname==='/api/admin'||pathname==='/api/interest') {
    let str=''
    for await (const chunk of req) {
      str+=chunk
      if(Buffer.byteLength(str)>2048)return res.writeHead(413).end()
    }
    req.body=str
    return pathname==='/api/admin'?admin(req,res):interest(req,res)
  }
  const path=pathname.replace(/\/$/,'')
  if(['','/demo','/panel','/privacy'].includes(path)) {
    req.query={doc:path.slice(1)||'home'}
    return site(req,res)
  }
  const match=path.match(/^\/assets\/(loops|ui)\/([a-z0-9-]+)\.webp$/)
  if(match) {
    req.query={doc:'image',folder:match[1],file:match[2]}
    return site(req,res)
  }
  const mime={css:'text/css',js:'text/javascript',png:'image/png',webp:'image/webp',txt:'text/plain',xml:'application/xml'}
  if(/^\/(?:assets\/)?[a-z0-9-]+\.[a-z]+$/.test(path)&&fs.existsSync('public'+path)){
    res.setHeader('Content-Type',mime[path.split('.').pop()])
    return res.end(fs.readFileSync('public'+path))
  }
  res.writeHead(404).end()
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
