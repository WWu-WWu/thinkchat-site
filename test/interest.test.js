import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import guide from '../guide.json' with {type:'json'}

delete process.env.VERCEL
process.env.TC_LOCAL = '1'
process.env.PANEL_KEY_HASH = randomBytes(32).toString('hex')
const {makeTicket, verifyTicket} = await import('../lib/interest.js')
const {default:interest} = await import('../api/interest.js')
const {getVisits} = await import('../lib/storage.js')
const id = () => randomBytes(12).toString('hex')
const lessonIds = guide.flatMap(group => group.topics.map((_, i) => group.id + '/' + (i + 1)))

async function submit(body, extra = {}, method = 'POST', url = '/api/interest') {
  const headers = {host:'localhost:4173', origin:'http://localhost:4173', 'x-thinkchat':'interest',
    'content-type':'application/json', 'sec-fetch-site':'same-origin', ...extra}
  const res = {setHeader(){}, end(value){ assert.equal(value, undefined) }}
  await interest({body, headers, method, url, socket:{remoteAddress:'192.0.2.7'}}, res)
  return res.statusCode
}

test('tickets are short-lived, signed and restricted to their page', t => {
  const issued = Date.now()
  const now = t.mock.method(Date, 'now', () => issued)
  const pageId = id()
  const ticket = makeTicket(pageId, '/demo')
  assert.equal(verifyTicket(ticket, '/demo'), pageId)
  assert.equal(verifyTicket(ticket, '/'), '')
  assert.equal(verifyTicket(ticket.replace(pageId, id()), '/demo'), '')
  assert.equal(verifyTicket(ticket + '.extra', '/demo'), '')
  assert.equal(makeTicket(pageId, '/panel'), '')
  assert.equal(makeTicket('not-a-page', '/'), '')
  now.mock.mockImplementation(() => issued - 1)
  assert.equal(verifyTicket(ticket, '/demo'), '')
  now.mock.mockImplementation(() => issued + 30 * 60000)
  assert.equal(verifyTicket(ticket, '/demo'), '')
})

test('only the action, page ID, time and approved lesson IDs are stored', async () => {
  const home = id(), demo = id()
  const download = {ticket:makeTicket(home, '/'), event:'download'}
  const tutorial = {ticket:makeTicket(demo, '/demo'), event:'lessons', lessons:['visual/7','analysis/1','visual/7']}
  assert.equal(await submit(JSON.stringify(download)), 204)
  assert.equal(await submit(tutorial), 204)
  const [a, b] = (await getVisits()).rows.slice(-2)
  assert.deepEqual(a, {event:'download', pageId:home, at:new Date(a.at).toISOString()})
  assert.deepEqual(b, {event:'lessons', pageId:demo, at:new Date(b.at).toISOString(), lessons:['analysis/1','visual/7']})
  const full = {ticket:makeTicket(id(), '/demo'), event:'lessons', lessons:lessonIds}
  assert.equal(await submit(Buffer.from(JSON.stringify(full))), 204)
  assert.deepEqual((await getVisits()).rows.at(-1).lessons, [...lessonIds].sort())
})

test('reject cross-origin, oversized, malformed and unapproved data without writes', async () => {
  const before = (await getVisits()).rows.length
  const home = {event:'download', ticket:makeTicket(id(), '/')}
  const demo = {event:'lessons', ticket:makeTicket(id(), '/demo'), lessons:['analysis/1']}
  assert.equal(await submit(home, {}, 'GET'), 405)
  assert.equal(await submit(home, {}, 'POST', '/api/interest?term=secret'), 400)
  for (const header of [{origin:undefined}, {origin:'https://other.test'}, {'x-thinkchat':''}, {'sec-fetch-site':'cross-site'}]) {
    assert.equal(await submit(home, header), 403)
  }
  assert.equal(await submit(home, {'content-type':'text/plain'}), 415)
  assert.equal(await submit(home, {'content-length':'2049'}), 413)
  assert.equal(await submit(' '.repeat(2049) + JSON.stringify(home), {'content-length':'1'}), 413)
  assert.equal(await submit({...demo, ticket:home.ticket}), 403)
  assert.equal(await submit({...home, ticket:demo.ticket}), 403)
  assert.equal(await submit({...home, ticket:'bad'}), 403)
  for (const data of ['{', null, [], {...home, lessons:[]}, {...demo, term:'hidden'}, {...home, event:'other'}]) {
    assert.equal(await submit(data), 400)
  }
  for (const lessons of [null, [], Array(70).fill('analysis/1'), ['unknown/1'], ['analysis/0'], ['analysis/1','analysis/11'],
    ['analysis/01'], ['analysis/1?term=hidden'], [['analysis/1']], ['#analysis']]) {
    assert.equal(await submit({...demo, lessons}), 400)
  }
  assert.equal((await getVisits()).rows.length, before)
})

const client = readFileSync(new URL('../interest.js', import.meta.url), 'utf8')
function page(hash, dialog) {
  const events = new EventTarget()
  const document = new EventTarget()
  const location = {hash}
  const ticket = makeTicket(id(), dialog ? '/' : '/demo')
  const requests = []
  document.querySelector = () => ({content:ticket})
  document.getElementById = key => ({lessons:{textContent:JSON.stringify(guide)}, versions:dialog})[key]
  class MutationObserver {
    constructor(fn) { this.listener = fn }
    observe(node) { node.changed = this.listener }
    disconnect() { delete dialog.changed }
  }
  runInNewContext(client, {document, location, MutationObserver,
    addEventListener:events.addEventListener.bind(events), removeEventListener:events.removeEventListener.bind(events),
    fetch(url, options) {
      assert.equal(url, '/api/interest')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.mode, 'same-origin')
      assert.equal(options.referrerPolicy, 'no-referrer')
      assert.equal(options.keepalive, true)
      requests.push(JSON.parse(options.body))
      return Promise.resolve()
    }
  })
  return {requests, ticket,
    go(hash) { location.hash = hash; events.dispatchEvent(new Event('hashchange')) },
    hide() { document.hidden = true; document.dispatchEvent(new Event('visibilitychange')) },
    leave() { events.dispatchEvent(new Event('pagehide')) }
  }
}

test('opening the version dialog counts once, including direct #download arrivals', () => {
  for (const open of [false, true]) {
    const dialog = {open}
    const p = page(open ? '#download' : '', dialog)
    assert.equal(p.requests.length, Number(open))
    dialog.open = true
    dialog.changed?.()
    dialog.changed?.()
    assert.deepEqual(p.requests, [{ticket:p.ticket, event:'download'}])
  }
})

test('tutorial reports only explicit known routes once on first hide or departure', () => {
  const blank = page('')
  blank.go('#unknown/1')
  blank.go('#analysis/1?term=private')
  blank.leave()
  assert.deepEqual(blank.requests, [])
  const p = page('#visual/2')
  p.go('#analysis')
  p.go('#analysis/1')
  p.go('#analysis/11')
  assert.deepEqual(p.requests, [])
  p.hide()
  p.go('#export/1')
  p.leave()
  assert.deepEqual(p.requests, [{ticket:p.ticket, event:'lessons', lessons:['analysis/1','visual/2']}])
  const all = page('')
  for (const lesson of lessonIds) all.go('#' + lesson)
  all.leave()
  assert.deepEqual(all.requests, [{ticket:all.ticket, event:'lessons', lessons:[...lessonIds].sort()}])
})
