import { testDb } from './database.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '../server/index.js'

test('Online pilot supports Android preflight, verifies emails, restricts business creation and survives process reopen', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'shplus-'))
  const file = join(dir, 'pilot.sqlite'),
    codes = new Map()
  const opts = await testDb(t)
  let current, base
  async function start() {
    current = (
      await app({
        file,
        adminEmail: 'owner@example.test',
        deliver: async (to, sub, body) => codes.set(to, body.match(/\d{8}/)[0]),
        ...opts,
      })
    ).server
    await new Promise((r) => current.listen(0, '127.0.0.1', r))
    base = 'http://127.0.0.1:' + current.address().port
  }
  const stop = () => new Promise((r) => current.close(r))
  t.after(async () => {
    if (current?.listening) await stop()
    rmSync(dir, { recursive: true, force: true })
  })
  await start()
  const origin = 'https://app.servicehubplus.invalid'
  const pre = await fetch(base + '/login', { method: 'OPTIONS', headers: { origin } })
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('access-control-allow-origin'), origin)
  assert.deepEqual(await (await fetch(base + '/healthz')).json(), { ok: true })
  assert.equal((await (await fetch(base + '/')).text()).includes('OWNER_SIGNUP_CODE'), false)
  async function post(url, body, token = '', status = 200) {
    const r = await fetch(base + url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, origin },
      body: JSON.stringify(body),
    })
    const result = await r.json()
    assert.equal(r.status, status, url + ' ' + (result.error || ''))
    return result
  }
  const password = randomBytes(12).toString('hex')
  const owner = { email: 'owner@example.test', name: 'Test Co', password }
  await post('/register', owner, '', 400)
  await post('/register', { ...owner, ownerCode: 'old-code' }, '', 400)
  await post('/signup-code', owner)
  await post('/register', { ...owner, verification: 'wrong' }, '', 400)
  const { token, active: bid } = await post('/register', {
    ...owner,
    verification: codes.get(owner.email),
  })
  const { state } = await post('/state', { bid }, token)
  const client = { email: 'client@example.test', name: 'Client' }
  const { state: updated } = await post(
    '/action',
    { bid, revision: state.revision, op: 'client', p: client },
    token,
  )
  const { code } = await post(
    '/action',
    { bid, revision: updated.revision, op: 'invite', p: { id: updated.clients[0].id } },
    token,
  )
  await post('/signup-code', client)
  const member = await post('/register', {
    ...client,
    password,
    invite: code,
    verification: codes.get(client.email),
  })
  await post('/new', { name: 'No' }, member.token, 403)
  await stop()
  await start()
  const auth = await post('/login', { email: owner.email, password })
  const restored = await post('/state', { bid }, auth.token)
  assert.equal(restored.state.clients[0].email, client.email)
})

test('Migration backfills existing workspaces, preserves logins, and requires verification for a plan request', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-migration-'))
  const opts = { ...(await testDb(t)), file: join(dir, 'legacy.sqlite') }
  const { openStore } = await import('../server/store.js')
  const { scryptSync } = await import('node:crypto')
  const db = await openStore(opts.file, opts.databaseUrl, opts.namespace)
  const password = randomBytes(12).toString('hex'),
    salt = randomBytes(20).toString('hex')
  const hash = scryptSync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  }).toString('hex')
  const email = 'earlier@example.test'
  await db.exec('INSERT INTO accounts VALUES(?,?,?,?)', 'earlier', email, salt, hash)
  const bid = await db.transaction(() => db.create('earlier', 'Existing business'))
  const original = (await db.get('SELECT body FROM businesses WHERE bid=?', bid)).body
  // Simulate the previous release, which had only core account, business and activity tables.
  for (const table of [
    'moderation_log',
    'business_access',
    'verified_accounts',
    'admin_sessions',
    'email_proofs',
  ])
    await db.exec('DROP TABLE ' + table)
  await db.db.close()
  let confirmation
  const { server, store } = await app({
    ...opts,
    approvalRequired: true,
    deliver: async (to, sub, body) => (confirmation = body.match(/\d{8}/)[0]),
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(async () => {
    await new Promise((r) => server.close(r))
    rmSync(dir, { recursive: true, force: true })
  })
  let token = ''
  async function post(path, p = {}, status = 200) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(p),
    })
    assert.equal(r.status, status, path)
    return r.json()
  }
  const login = await post('/login', { email, password })
  token = login.token
  assert.equal(login.verified, false)
  assert.equal(login.businesses[0].status, 'Active')
  assert.equal((await store.get('SELECT body FROM businesses WHERE bid=?', bid)).body, original)
  assert.equal((await post('/state', { bid })).subscription.plan, 'Free')
  const payload = { bid, p: { action: 'request', version: 0 } }
  await post('/subscription', payload, 403)
  await post('/email-code')
  assert.equal((await post('/confirm-email', { code: confirmation })).verified, true)
  assert.ok((await post('/subscription', payload)).subscription.requestAt > 0)
})
