import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { app } from '../server/index.js'
import { testDb } from './database.js'
import { today, offset } from '../shared/model.js'
const cronKey = randomBytes(24).toString('hex')
const device = (categories = ['business', 'billing', 'support', 'renewals']) => ({
  device: randomUUID(),
  binding: randomUUID(),
  categories,
})
const lead = 'lead@example.test'
async function setup(t, provider = null) {
  const codes = new Map()
  const { server, push, store } = await app({
    ...(await testDb(t)),
    adminEmail: lead,
    file: ':memory:',
    provider,
    cronKey,
    limit: 200,
    deliver: async (to, subject, body) => codes.set(to, body.match(/\d{8}/)?.[0]),
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((r) => server.close(r)))
  async function post(path, body = {}, token = '', expected = 200) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await r.json()
    assert.equal(r.status, expected, path + ' ' + (data.error || ''))
    return data
  }
  const signup = async (email, invite) => {
    await post('/signup-code', { email })
    const a = await post('/register', {
      email,
      invite,
      verification: codes.get(email),
      name: 'Fictional business',
      password: 'Long example ' + randomUUID(),
    })
    const run = (path, b = {}, status) => post(path, { bid: a.active, ...b }, a.token, status)
    return {
      ...a,
      run,
      bind: (p, status) => run('/phone', { p }, status),
      act: async (op, p) =>
        run('/action', { p, op, revision: (await run('/state')).state.revision }),
    }
  }
  const feed = async (phone, ack = []) =>
    (await post('/phone/feed', { p: { ...phone, ack } })).items
  return { post, push, store, signup, feed, codes }
}
test('Private phone feed, scoped events, permissions, opt-out, acknowledgment and logout', async (t) => {
  const { signup, post, feed, codes } = await setup(t)
  const boss = await signup(lead),
    admin = device(['admin'])
  await boss.bind(admin, 428)
  await boss.run('/admin-code')
  await boss.run('/admin-unlock', { code: codes.get(lead) })
  await boss.bind(admin)
  const owner = await signup('owner@example.test'),
    o = device()
  await owner.bind(device(['admin']), 403)
  await owner.bind(o)
  const add = async (email) => {
    const c = (await owner.act('client', { name: 'Private', email })).state.clients[0]
    const invite = (await owner.act('invite', { id: c.id })).code
    const user = await signup(email, invite),
      phone = device()
    await user.bind(phone)
    return { user, phone, c }
  }
  const alice = await add('one@example.test'),
    bob = await add('two@example.test')
  const invoice = (
    await owner.act('invoice', {
      clientId: alice.c.id,
      label: 'Confidential',
      amount: '56000',
      due: offset(today(), 4),
    })
  ).state.invoices[0]
  const rows = await feed(alice.phone)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].record, invoice.id)
  assert.deepEqual(await feed(alice.phone), rows)
  assert.doesNotMatch(JSON.stringify(rows), /Private|Confidential|56000|@example/)
  assert.equal((await feed(bob.phone)).length, 0)
  assert.equal((await feed(alice.phone, [rows[0].event])).length, 0)
  const ticket = (
    await alice.user.act('ticket', { title: 'Private', text: 'Private', priority: 'Normal' })
  ).state.tickets[0]
  assert.equal((await feed(alice.phone)).length, 0)
  await owner.act('reply', { id: ticket.id, text: 'Private', internal: true, status: 'Open' })
  assert.equal((await feed(alice.phone)).length, 0)
  await owner.act('reply', { id: ticket.id, text: 'Public reply', status: 'Open' })
  assert.equal((await feed(alice.phone))[0].record, ticket.id)
  await owner.act('toggleClient', { id: alice.c.id })
  assert.equal((await feed(alice.phone)).length, 0)
  const ownerEvents = await feed(o)
  assert.equal(ownerEvents.filter((e) => e.target === 'Clients').length, 2)
  assert.equal(ownerEvents.filter((e) => e.target === 'Support').length, 1)
  await owner.run('/subscription', { p: { action: 'request', version: 0 } })
  assert.deepEqual((await feed(admin)).map((r) => r.title).sort(), [
    'New business registered',
    'Premium upgrade requested',
  ])
  await owner.bind({ ...o, categories: ['renewals'] })
  assert.deepEqual(await feed(o), [])
  await post('/phone/feed', { p: { ...o, binding: randomUUID() } }, '', 403)
  await bob.user.bind({ ...bob.phone, disable: true })
  await post('/phone/feed', { p: bob.phone }, '', 403)
  await owner.run('/logout')
  await post('/phone/feed', { p: o }, '', 403)
})
test('Phone checks trigger 7, 3, 1 day reminders and plan expiry once, even if the optional scheduler runs too', async (t) => {
  const { signup, post, store, feed } = await setup(t)
  const a = await signup('test@example.test'),
    p = device()
  await a.bind(p)
  await store.transaction(async () => {
    const b = await store.read(a.active)
    b.services = [7, 3, 1, 2].map((n) => ({
      id: randomUUID(),
      name: 'Example',
      status: 'Expiring',
      cycle: 'Monthly',
      due: offset(today(), n),
      history: [],
      auto: false,
    }))
    await store.write(b, a.phone.uid, 'seed')
    await store.exec(
      "UPDATE business_access SET tier='Premium',until_ms=? WHERE bid=?",
      Date.now() - 60000,
      a.active,
    )
  })
  const items = await feed(p)
  assert.equal(items.length, 4)
  assert.equal(items.filter((i) => i.title === 'Premium expired').length, 1)
  assert.equal(items.filter((i) => i.target === 'Services').length, 3)
  await post('/jobs/reminders', {}, 'bad', 403)
  await post('/jobs/reminders', {}, cronKey)
  await post('/jobs/reminders', {}, cronKey)
  assert.equal((await feed(p)).length, 4)
  await feed(
    p,
    items.map((i) => i.event),
  )
  await post('/jobs/reminders', {}, cronKey)
  assert.equal((await feed(p)).length, 0)
})
test('Optional push uses opaque data, recovers invalid registrations and avoids duplicate sends', async (t) => {
  const seen = []
  const { signup, push, feed } = await setup(t, {
    config: { project: 'sample' },
    send: async (token, p) => {
      seen.push(p)
      return p.title === 'Invalid' ? 'invalid' : 'ok'
    },
  })
  const a = await signup('push@example.test'),
    p = { ...device(), registration: randomUUID() }
  await a.bind(p)
  await push.flush()
  await push.enqueue(a.active, randomUUID(), 'business', 'Subscription', '', 'Review')
  await Promise.all([push.flush(), push.flush()])
  await push.flush()
  assert.equal(seen.length, 1)
  await push.enqueue(a.active, randomUUID(), 'business', 'Subscription', '', 'Invalid')
  await push.flush()
  delete p.registration
  assert.equal((await feed(p))[0].title, 'Invalid')
})

test('An overdue bill, direct transfer and its confirmation route to authorized devices only', async (t) => {
  const { signup, feed, store, post } = await setup(t)
  const owner = await signup('orders@example.test'),
    clientAddr = 'subscriber@example.test'
  const c = (await owner.act('client', { name: 'Example', email: clientAddr })).state.clients[0]
  const member = await signup(clientAddr, (await owner.act('invite', { id: c.id })).code)
  const a = device(['billing']),
    b = device(['billing'])
  await owner.bind(a)
  await member.bind(b)
  await owner.act('settings', {
    route: 'Bank',
    bank: 'Example',
    name: 'Test',
    holder: 'Testing',
    number: '0123456789',
  })
  const i = (
    await owner.act('invoice', {
      clientId: c.id,
      label: 'Test',
      due: offset(today(), -1),
      amount: '50',
    })
  ).state.invoices[0]
  assert.equal((await feed(b))[0].title, 'Invoice overdue')
  const payment = (await member.act('transfer', { id: i.id, reference: 'FAKE-123' })).state
    .payments[0]
  assert.ok((await feed(a)).some((m) => m.title === 'Transfer awaiting review'))
  assert.ok(!(await feed(b)).some((m) => m.title === 'Transfer awaiting review'))
  await owner.act('confirm', { id: payment.id })
  const received = await feed(b)
  assert.equal(received.length, 1)
  assert.equal(received[0].title, 'Test payment confirmed')
  assert.equal(received[0].record, payment.id)
  assert.ok((await feed(a)).some((m) => m.title === 'Test payment confirmed'))
  await store.exec("UPDATE business_access SET status='Suspended' WHERE bid=?", owner.active)
  assert.deepEqual(await feed(a), [])
  assert.deepEqual(await feed(b), [])
  await store.exec('UPDATE phones SET expires=0')
  await post('/phone/feed', { p: b }, '', 403)
})
