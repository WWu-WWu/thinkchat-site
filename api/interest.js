import guide from '../guide.json' with {type:'json'}
import {local} from '../lib/auth.js'
import {verifyTicket} from '../lib/interest.js'
import {saveVisit} from '../lib/storage.js'

const lessonIds = new Set(guide.flatMap(group => group.topics.map((_, i) => group.id + '/' + (i + 1))))
const maxBytes = 2048

export default async function interest(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const end = status => { res.statusCode = status; res.end() }
  if (req.method !== 'POST') return end(405)
  const h = req.headers
  if (!h.host || h.origin !== (local ? 'http://' : 'https://') + h.host ||
      h['x-thinkchat'] !== 'interest' ||
      (h['sec-fetch-site'] !== undefined && h['sec-fetch-site'] !== 'same-origin')) return end(403)
  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(h['content-type'] || '')) return end(415)
  if (req.url?.includes('?')) return end(400)
  if (h['content-length'] !== undefined &&
      (!/^\d+$/.test(h['content-length']) || Number(h['content-length']) > maxBytes)) return end(413)

  let data
  try {
    const body = req.body
    const raw = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
    if (Buffer.byteLength(raw) > maxBytes) return end(413)
    data = JSON.parse(raw)
  } catch { return end(400) }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return end(400)
  const {event, ticket} = data
  if (event !== 'download' && event !== 'lessons') return end(400)
  const demo = event === 'lessons'
  const pageId = verifyTicket(ticket, demo ? '/demo' : '/')
  if (!pageId) return end(403)
  if (Object.keys(data).length !== (demo ? 3 : 2)) return end(400)
  const record = {event, pageId, at:new Date().toISOString()}
  if (demo) {
    const {lessons} = data
    if (!Array.isArray(lessons) || !lessons.length || lessons.length > 69 ||
        !lessons.every(id => lessonIds.has(id))) return end(400)
    record.lessons = [...new Set(lessons)].sort()
  }
  try {
    await saveVisit(record, {idempotencyKey:'interest-' + pageId})
    return end(204)
  } catch { return end(503) }
}
