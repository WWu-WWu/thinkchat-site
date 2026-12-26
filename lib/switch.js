// Deliberately limited to the public availability bit. No visitor or admin access.
import { createHash, timingSafeEqual } from 'node:crypto'

export function switchHandler(read, write) {
  return async function control(request) {
    const reply = (code, data = {}) => Response.json(data, {status:code,
      headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}})
    const expected = process.env.SWITCH_KEY_HASH
    const auth = request.headers.get('authorization') || ''
    if (!/^[a-f0-9]{64}$/.test(expected || '') || !/^Bearer [a-f0-9]{64}$/.test(auth)
      || !timingSafeEqual(createHash('sha256').update(auth.slice(7)).digest(), Buffer.from(expected,'hex'))) {
      return reply(401)
    }
    if (request.method !== 'POST' || request.headers.has('origin')
      || request.headers.get('content-type') !== 'application/json') return reply(403)
    const data = await request.json().catch(()=>null)
    if (!['read','pause','resume'].includes(data?.action)) return reply(400)
    try {
      if (data.action !== 'read') await write(data.action === 'pause')
      const paused = await read()
      if (typeof paused!=='boolean' || (data.action !== 'read' && paused !== (data.action === 'pause'))) return reply(409)
      return reply(200, {paused})
    } catch { return reply(503) }
  }
}
