import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../server/index.js'
import { testDb } from './database.js'
import { plusMonth } from '../server/platform.js'
import { randomBytes } from 'node:crypto'
const admin = 'lead@example.test',
  password = randomBytes(16).toString('hex')
async function fixture(t, approvalRequired = false) {
  const codes = new Map()
  const service = await app({
    ...(await testDb(t)),
    file: ':memory:',
    adminEmail: admin,
    approvalRequired,
    limit: 150,
    deliver: async (to, subject, body) => codes.set(to, body.match(/\d{8}/)[0]),
  })
  const { store, server } = service
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((r) => server.close(r)))
  async function call(path, p = {}, token = '', status = 200) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(p),
    })
    const data = await res.json()
    assert.equal(res.status, status, path + ' ' + (data.error || ''))
    return data
  }
  async function signup(email, invite) {
    await call('/signup-code', { email })
    return call('/register', {
      email,
      password,
      invite,
      name: 'Test ' + email,
      verification: codes.get(email),
      admin: true,
      tier: 'Premium',
      status: 'Active',
    })
  }
  const boss = await signup(admin)
  const root = (path, p = {}, s) => call(path, p, boss.token, s)
  await root('/admin', {}, 428)
  await root('/admin-code')
  await root('/admin-unlock', { code: codes.get(admin) })
  const manage = async (bid, action, reason = 'Reviewed', status = 200) => {
    const entry = (await root('/admin')).businesses.find((b) => b.id === bid)
    return root('/admin-action', { bid, p: { version: entry.version, action, reason } }, status)
  }
  return { call, codes, root, signup, manage, store, boss }
}
test('Email proof gates owner signup, resends, replay, expiry and administrator privileges', async (t) => {
  const { call, codes, root, store } = await fixture(t)
  const email = 'pending@example.test'
  await call('/signup-code', { email })
  await call('/signup-code', { email }, '', 429)
  const payload = { name: 'Test', email, password, verification: codes.get(email) }
  await call('/register', { ...payload, email: 'elsewhere@example.test' }, '', 400)
  for (let n = 0; n < 5; n++)
    await call('/register', { ...payload, verification: '00000000' }, '', 400)
  await call('/register', payload, '', 400)
  await store.exec('UPDATE email_proofs SET issued=0')
  await call('/register', payload, '', 400)
  await call('/signup-code', { email })
  const owner = await call('/register', { ...payload, verification: codes.get(email) })
  assert.equal(owner.verified, true)
  assert.equal(owner.admin, false)
  await call('/admin-code', {}, owner.token, 403)
  await call('/admin-action', { bid: owner.active, p: { action: 'grant' } }, owner.token, 403)
  await root('/admin-unlock', { code: codes.get(admin) }, 400)
  await store.exec('UPDATE admin_sessions SET expires=0')
  await root('/admin', {}, 428)
})
test('Auto approval, separate clients, suspension, manual Premium, expiry and numeric limit', async (t) => {
  const { signup, call, root, manage, store } = await fixture(t)
  const owner = await signup('company@example.test'),
    bid = owner.active
  const use = (path, p = {}, status = 200) => call(path, { bid, ...p }, owner.token, status)
  const state = async () => use('/state')
  const act = async (op, p, status) =>
    use('/action', { op, p, revision: (await state()).state.revision }, status)
  assert.equal((await state()).subscription.plan, 'Free')
  for (let i = 0; i < 10; i++)
    await act('client', { name: 'Client ' + i, email: 'c' + i + '@example.test' })
  const user = { name: 'Other', email: 'new@example.test' }
  await act('client', user, 422)
  const first = (await state()).state.clients[0]
  const code = (await act('invite', { id: first.id })).code
  const client = await signup(first.email, code)
  await call('/subscription', { bid, p: { action: 'request', version: 0 } }, client.token, 403)
  await use('/subscription', { p: { action: 'grant', version: 0 } }, 400)
  await use('/subscription', { p: { action: 'request', version: 0 } })
  const q = await root('/admin')
  assert.equal(q.price, 4500)
  assert.ok(q.businesses.find((i) => i.id === bid).requestAt > 0)
  assert.ok(!JSON.stringify(q).includes('c9@example.test'))
  await manage(bid, 'grant')
  await root('/admin-action', { bid, p: { action: 'downgrade', version: 1 } }, 409)
  assert.equal((await state()).subscription.plan, 'Premium')
  await act('client', user)
  await manage(bid, 'suspend', 'Review needed')
  await use('/state', {}, 423)
  await call('/state', { bid }, client.token, 423)
  await use('/action', { op: 'client', p: user }, 423)
  await use('/subscription', { p: { action: 'request' } }, 423)
  await manage(bid, 'restore')
  await store.exec('UPDATE business_access SET until_ms=1 WHERE bid=?', bid)
  assert.equal((await state()).state.clients.length, 11)
  assert.equal((await state()).subscription.plan, 'Free')
  await act('toggleClient', { id: first.id })
  await act('toggleClient', { id: first.id }, 422)
  await act('client', { ...user, id: (await state()).state.clients[0].id, name: 'Still editable' })
  assert.equal(new Date(plusMonth(Date.UTC(2028, 0, 31))).toISOString().slice(0, 10), '2028-02-29')
})
test('Manual review is optional and cannot be bypassed with a second business', async (t) => {
  const { signup, call, manage } = await fixture(t, true)
  const a = await signup('second@example.test')
  assert.equal(a.businesses[0].status, 'Pending')
  await call('/state', { bid: a.active }, a.token, 423)
  await manage(a.active, 'approve')
  await call('/state', { bid: a.active }, a.token)
  const second = await call('/new', { name: 'Second' }, a.token)
  await call('/state', { bid: second.active }, a.token, 423)
})

test('Requests can be cancelled or declined, and renewals extend only once per decision', async (t) => {
  const { signup, manage, call, root } = await fixture(t)
  const owner = await signup('plan@example.test'),
    bid = owner.active
  const sub = async (action, version) =>
    call('/subscription', { bid, p: { action, version } }, owner.token)
  await sub('request', 0)
  assert.equal((await sub('withdraw', 1)).subscription.requestAt, 0)
  await sub('request', 2)
  await manage(bid, 'decline', 'Need details')
  const get = async () => call('/state', { bid }, owner.token)
  const rejected = await get()
  assert.equal(rejected.subscription.requestAt, 0)
  assert.equal(rejected.subscription.plan, 'Free')
  assert.match(rejected.state.events[0].title, /Need details/)
  await manage(bid, 'grant')
  const initial = (await get()).subscription
  await manage(bid, 'grant')
  await root('/admin-action', { bid, p: { action: 'grant', version: initial.version } }, 409)
  assert.equal((await get()).subscription.until, plusMonth(initial.until))
  await manage(bid, 'downgrade')
  assert.equal((await get()).subscription.plan, 'Free')
})
