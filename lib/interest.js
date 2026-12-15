import {createHmac, timingSafeEqual} from 'node:crypto'
import {local} from './auth.js'

const lifetime = 30 * 60 * 1000

// Bind a short-lived ticket to a single page and its allowed action.
function sign(value, path) {
  const key = local ? process.env.PANEL_KEY_HASH : process.env.PANEL_DATA_KEY
  if (!/^[0-9a-f]{64}$/i.test(key || '') || (path !== '/' && path !== '/demo')) return ''
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update('thinkchat:interest:v1\0' + path + '\0' + value).digest('base64url')
}

export function makeTicket(pageId, path) {
  if (typeof pageId !== 'string' || !/^[0-9a-f]{24}$/.test(pageId)) return ''
  const value = Date.now() + '.' + pageId
  const signature = sign(value, path)
  return signature ? value + '.' + signature : ''
}

export function verifyTicket(ticket, path) {
  if (typeof ticket !== 'string' || !/^\d{13}\.[0-9a-f]{24}\.[A-Za-z0-9_-]{43}$/.test(ticket)) return ''
  const [issued, pageId, signature] = ticket.split('.')
  const age = Date.now() - Number(issued)
  if (age < 0 || age >= lifetime) return ''
  const expected = sign(issued + '.' + pageId, path)
  return expected && timingSafeEqual(Buffer.from(expected), Buffer.from(signature)) ? pageId : ''
}
