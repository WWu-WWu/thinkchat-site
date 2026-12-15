import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { PollingQueueClient } from '@vercel/queue'
import { createBatchStore } from '../lib/batches.js'
import { seal } from '../lib/visits.js'

const key = randomBytes(32).toString('hex')
const token = () => seal({ at: new Date().toISOString() }, key)
const day = 86400000
const empty = async () => ({ blobs: [] })

test('the actual polling SDK sends ciphertext and only acknowledges after one private write', async t => {
  const queue = new PollingQueueClient({ region: 'iad1', deploymentId: null, token: 'offline' })
  const messages = []
  const originals = Array.from({ length: 18 }, token)
  let sent, written, acks = 0, polls = 0
  t.mock.method(globalThis, 'fetch', async (url, { method, headers, body }) => {
    assert.equal(headers.has('Vqs-Deployment-Id'), false)
    if (body) {
      sent = headers
      messages.push(JSON.parse(Buffer.from(body).toString()))
      return Response.json({ messageId: String(messages.length) })
    }
    if (method === 'DELETE') {
      assert.ok(written)
      acks++
      return new Response(null, { status: 204 })
    }
    polls++
    assert.equal(headers.get('Vqs-Max-Messages'), '1')
    if (!messages.length) return new Response(null, { status: 204 })
    const part = ['--visits', 'Content-Type: application/json',
      'Vqs-Message-Id: ' + polls, 'Vqs-Receipt-Handle: r' + polls,
      'Vqs-Timestamp: ' + new Date().toISOString(), '',
      JSON.stringify(messages.shift()), '--visits--', ''].join('\r\n')
    return new Response(part, { headers: { 'Content-Type': 'multipart/mixed; boundary=visits' } })
  })
  const store = createBatchStore(queue, {
    list: empty,
    async put(path, body, options) {
      assert.match(path, /^visit-batches\/v1\//)
      assert.equal(options.access, 'private')
      assert.equal(options.ttlDays, 7)
      assert.equal(written, undefined)
      written = JSON.parse(body)
    }
  })
  for (const value of originals) await store.enqueue(value, { idempotencyKey: 'key-' + messages.length })
  assert.equal(sent.get('Vqs-Retention-Seconds'), '604800')
  assert.equal(sent.get('Vqs-Idempotency-Key'), 'key-17')
  assert.equal(polls, 0)
  assert.equal(JSON.stringify(messages) === JSON.stringify(originals), true)
  const [first, second] = await Promise.all([store.readBatches(), store.readBatches()])
  assert.equal(first.warning, false)
  assert.equal(first.pending, false)
  assert.ok(first === second)
  assert.equal(written.length, 18)
  assert.equal(acks, 18)
  assert.ok(originals.every(value => first.tokens.includes(value)))
  const before = polls
  await store.readBatches()
  assert.equal(polls - before, 1)
})

test('failed writes stay unacknowledged, independent TTLs and readable history survive', async () => {
  const fresh = token(), old = token(), past = token()
  const messages = [[fresh, 0], [old, 5.2], [fresh, 0], [null, 0]]
  const confirmed = [], writes = []
  const store = createBatchStore({
    async receive(topic, group, handler) {
      const message = messages.shift()
      if (!message) return
      const [value, age] = message
      await handler(value, { createdAt: new Date(Date.now() - age * day) })
      confirmed.push(value)
    }
  }, {
    async list({ cursor }) {
      const paths = cursor ? ['ok'] : ['broken']
      const blobs = paths.map(pathname => ({ pathname, uploadedAt: new Date() }))
      return { blobs, cursor: 'next', hasMore: !cursor }
    },
    async get(path) {
      if (path === 'broken') throw Error('unavailable')
      return { stream: JSON.stringify([past, fresh]) }
    },
    async put(path, body, { ttlDays }) {
      writes.push(ttlDays)
      if (ttlDays === 2) throw Error('unavailable')
    }
  })
  const result = await store.readBatches()
  assert.equal(result.warning, true)
  assert.deepEqual(writes.sort(), [2, 7])
  assert.ok(confirmed.length === 2 && confirmed.every(value => value === fresh))
  assert.ok(result.tokens.length === 2 && result.tokens.includes(fresh) && result.tokens.includes(past))
})

test('queue failures preserve archived tokens and propagate on send', async () => {
  const fail = async () => { throw Error('offline') }
  const value = token()
  let gets = 0, listed = true
  const store = createBatchStore({ receive: fail, send: fail }, {
    list: async () => ({ blobs: listed ? [{ pathname: 'batch', uploadedAt: new Date() }] : [] }),
    get: async () => { gets++; return { stream: JSON.stringify([value]) } }
  })
  await assert.rejects(store.enqueue(value), /offline/)
  for (let i = 0; i < 2; i++) {
    const result = await store.readBatches()
    assert.ok(result.warning && result.tokens.includes(value))
  }
  assert.equal(gets, 1)
  listed = false
  assert.equal((await store.readBatches()).tokens.length, 0)
})

test('a dashboard read caps the drain at 200 and signals a refresh', async () => {
  let remaining = 201, writes = 0
  const store = createBatchStore({
    async receive(topic, group, handler) {
      if (remaining > 0) {
        remaining--
        await handler(token(), { createdAt: new Date() })
      }
    }
  }, { list: async () => { throw Error('history unavailable') }, put: async () => { writes++ } })
  const page = await store.readBatches()
  assert.equal(page.tokens.length, 200)
  assert.equal(page.pending, true)
  assert.equal(page.warning, true)
  assert.equal(writes, 8)
  assert.equal((await store.readBatches()).pending, false)
})
