import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { PollingQueueClient } from '@vercel/queue'
import { get, list, put } from '@vercel/blob'

const topic = 'thinkchat-production-visits-v1'
const group = 'archive-v1'
const prefix = 'visit-batches/v1/'
const day = 86400000
const width = 25
const isToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{38,}$/.test(value)

export function createBatchStore(queue, blob) {
  let reading
  const cache = new Map()

  async function enqueue(token, { idempotencyKey } = {}) {
    if (!isToken(token)) throw Error('Invalid encrypted visit')
    await queue.send(topic, token, {
      retentionSeconds: 604800,
      ...(idempotencyKey ? { idempotencyKey } : {})
    })
  }

  async function read() {
    const tokens = new Set()
    const stale = new Set(cache.keys())
    let warning = false
    let pending = false
    function remember(path, values) {
      for (const value of values) tokens.add(value)
      if (cache.size >= 256) cache.delete(cache.keys().next().value)
      cache.set(path, values)
    }

    async function archive(batch, ttlDays) {
      // Seal this slice before starting I/O. Late arrivals need their own write.
      await delay(120)
      slices.delete(ttlDays)
      const path = prefix + randomUUID() + '.json'
      const values = [...batch]
      await blob.put(path, JSON.stringify(values), {
        access: 'private', addRandomSuffix: false, contentType: 'application/json', ttlDays
      })
      remember(path, values)
    }

    // SDK 0.12 awaits each callback and ACK serially within a receive.
    // Parallel one-message polls let every callback wait for the same durable put.
    const slices = new Map()
    async function drain() {
      for (let round = 0; round < 8; round++) {
        const peers = []
        let count = 0
        async function collect(token, { createdAt }) {
          if (++count === 1) {
            for (let i = 1; i < width; i++) peers.push(poll())
          }
          if (!isToken(token) || !Number.isFinite(+createdAt)) throw Error('Invalid encrypted visit')
          // Separate age buckets so an old delivery cannot expire newer visits early.
          const ttl = Math.max(1, Math.min(7, Math.ceil((+createdAt + 7 * day - Date.now()) / day)))
          if (!slices.has(ttl)) {
            const batch = new Set()
            slices.set(ttl, { batch, saved: archive(batch, ttl) })
          }
          const slice = slices.get(ttl)
          slice.batch.add(token)
          await slice.saved
        }
        async function poll() {
          try {
            await queue.receive(topic, group, collect, {
              limit: 1, visibilityTimeoutSeconds: 30, cursorFallback: 'earliest'
            })
          } catch {
            warning = pending = true
          }
        }
        await poll() // An empty dashboard refresh needs only one poll.
        await Promise.all(peers)
        if (count < width || pending) return
      }
      pending = true
    }

    async function load({ pathname, uploadedAt }) {
      if (Date.now() - new Date(uploadedAt).getTime() >= 7 * day) return
      stale.delete(pathname)
      try {
        const cached = cache.get(pathname)
        if (cached) {
          for (const value of cached) tokens.add(value)
          return
        }
        const file = await blob.get(pathname, { access: 'private', useCache: false })
        const values = await new Response(file.stream).json()
        if (!Array.isArray(values)) throw Error('Invalid visit archive')
        const valid = values.filter(isToken)
        if (valid.length === values.length) remember(pathname, valid)
        else {
          warning = true
          for (const value of valid) tokens.add(value)
        }
      } catch {
        warning = true
      }
    }

    async function history() {
      let cursor
      do {
        const page = await blob.list({ prefix, cursor, limit: 1000 })
        for (let i = 0; i < page.blobs.length; i += 10) {
          await Promise.all(page.blobs.slice(i, i + 10).map(load))
        }
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      // A cached immutable object is usable only while Blob still lists it.
      for (const path of stale) cache.delete(path)
    }

    await Promise.all([drain(), history().catch(() => { warning = true })])
    return { tokens: [...tokens], pending, warning }
  }

  function readBatches() {
    return reading ??= read().finally(() => { reading = undefined })
  }
  return { enqueue, readBatches }
}

export const { enqueue, readBatches } = createBatchStore(
  new PollingQueueClient({ region: 'iad1', deploymentId: null }),
  { get, list, put }
)
