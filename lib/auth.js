import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto'
import {accountConfigured, sessionScope} from './account.js'
export const local = !process.env.VERCEL && process.env.TC_LOCAL==='1'
const name = local ? 'tc-local' : '__Host-tc-admin'
const lifetime=8*3600
export const hash=value=>createHash('sha256').update(value).digest('hex')
function equal(a,b) {
  const left=Buffer.from(a),right=Buffer.from(b)
  return left.length===right.length && timingSafeEqual(left,right)
}
export const configured=()=>accountConfigured(process.env) && process.env.PANEL_SESSION_SECRET?.length>=32
const sign=value=>createHmac('sha256',process.env.PANEL_SESSION_SECRET)
  .update(sessionScope(process.env)).update(value).digest('base64url')
export function cookie(login) {
  const value=String(Date.now()+lifetime*1000)+'.'+randomBytes(16).toString('hex')
  const session=login ? value+'.'+sign(value) : ''
  return name+'='+session+'; HttpOnly; Path=/; SameSite=Strict; Max-Age='+(login?lifetime:0)+(local?'':'; Secure')
}
export function valid(req) {
  if(!configured())return false
  const raw=(req.headers.cookie||'').split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1) || ''
  const [exp,nonce,sig]=raw.split('.')
  return /^\d{13}\.\w{32}\.[a-zA-Z0-9_-]{43}$/.test(raw) && Number(exp)>Date.now() && equal(sign(exp+'.'+nonce),sig)
}

const attempts=new Map()
export function excessive(ip) {
  const now=Date.now()
  const old=attempts.get(ip)
  if (!old || old.until<now) {
    if (attempts.size>=1024) attempts.delete(attempts.keys().next().value)
    attempts.set(ip,{until:now+60000,n:1})
    return false
  }
  return ++old.n>10
}
