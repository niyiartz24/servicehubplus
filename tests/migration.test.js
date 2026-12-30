import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, scryptSync } from 'node:crypto'
import { Client } from 'pg'
import { app } from '../server/index.js'
import { openStore } from '../server/store.js'
import { pinMode } from '../server/payment-guard.js'
import { cleanBusiness, runImport } from '../server/migrate-accounts.js'
import { activeDatabase, liveTarget } from '../server/target.js'
import { workspace, reminders, act } from '../shared/model.js'

const row = (b) => ({ bid: b.id, body: JSON.stringify(b) })
test('Financial fields, bank details, reminders and stale client attributes stay in the pilot', () => {
  const b = workspace('one', 'Studio')
  Object.assign(b, {
    route: 'Bank',
    account: { bank: 'Test bank' },
    tax: 750,
    invoices: [{ amount: 600 }],
    payments: [{ amount: 600 }],
    events: [{ title: 'invoice paid' }],
    requests: [{ amount: 500 }],

    balance: 999,
  })
  b.clients.push({
    id: 'c',
    name: 'Ada',
    email: 'ada@example.test',
    enabled: false,
    phone: '123',
    balance: 999,
    payments: [{}],
  })
  const clean = JSON.parse(cleanBusiness(row(b)).body)
  const expected = workspace('one', 'Studio')
  expected.tax = 750
  expected.clients = [
    {
      id: 'c',
      name: 'Ada',
      email: 'ada@example.test',
      phone: '123',
      enabled: false,
      linked: false,
      internal: '',
      at: '',
      contact: '',
    },
  ]
  assert.deepEqual(clean, expected)
  b.payments[0].live = true
  assert.throws(() => cleanBusiness(row(b)), /live payments/)
})
// Run exclusively on a disposable local PostgreSQL cluster with CREATEDB.
const url = process.env.MIGRATION_TEST_URL
test(
  'Rehearse and migrate between separate disposable Postgres databases',
  { skip: !url },
  async (t) => {
    const base = new URL(url)
    assert.equal(base.hostname, '127.0.0.1')
    const admin = new Client({ connectionString: url })
    await admin.connect()
    const suffix = randomBytes(8).toString('hex')
    const sourceName = 'pilot_' + suffix,
      targetName = 'servicehub_live_' + suffix
    const dbUrl = (name) => new URL('/' + name, base).href
    const src = dbUrl(sourceName),
      dst = dbUrl(targetName)
    const created = []
    let pilot, server
    t.after(async () => {
      if (server?.listening) await new Promise((r) => server.close(r))
      await pilot?.db.close()
      for (const name of created) await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)')
      await admin.end()
    })
    for (const name of [sourceName, targetName]) {
      await admin.query('CREATE DATABASE ' + name)
      created.push(name)
    }
    pilot = await openStore(null, src)
    await pinMode(pilot, 'test')
    const password = randomBytes(16).toString('hex'),
      salt = randomBytes(20).toString('hex')
    const pwd = scryptSync(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    }).toString('hex')
    for (const uid of ['owner', 'client']) {
      await pilot.exec(
        'INSERT INTO accounts VALUES(?,?,?,?)',
        uid,
        uid + '@example.test',
        salt,
        pwd,
      )
      await pilot.exec('INSERT INTO verified_accounts VALUES(?,?)', uid, Date.now())
    }
    const bid = await pilot.transaction(() => pilot.create('owner', 'Studio'))
    const other = await pilot.transaction(() => pilot.create('owner', 'Second', 'Suspended'))
    const b = await pilot.read(bid)
    b.clients = [
      { id: 'a', name: 'Client', email: 'client@example.test', linked: true, enabled: true },
      { id: 'b', name: 'Paused', email: 'paused@example.test', enabled: false },
    ]
    b.payments = [{ status: 'Paid', route: 'Wallet', amount: 9000, fee: 500 }]
    b.projects = [{ id: 'project', clientId: 'a', name: 'Site', invoices: ['TEST'] }]
    b.plans = [{ id: 'plan', type: 'Domain', name: 'Yearly', amount: 9000, enabled: true }]
    b.services = [
      {
        id: 'service',
        name: 'Renewal',
        type: 'Domain',
        clientId: 'a',
        projectId: 'project',
        planId: 'plan',
        cycle: 'Yearly',
        due: '2030-08-05',
        status: 'Active',
        auto: true,
        history: [{ action: 'Paid' }],
        lastPayment: 'TEST',
      },
    ]
    b.requests = [{ amount: 500, status: 'Settled' }]
    b.invoices = [
      { status: 'Paid', amount: 9000 },
      { status: 'Pending', amount: 2000 },
    ]
    await pilot.transaction(() => pilot.write(b, 'owner', 'fixture'))
    await pilot.exec("INSERT INTO members VALUES(?,?,'client','a')", bid, 'client')
    await pilot.exec("INSERT INTO charges VALUES('TEST',?,NULL)", bid)
    await pilot.exec(
      "UPDATE business_access SET tier='Premium',until_ms=?,requested=100 WHERE bid=?",
      Date.now() + 86400000,
      bid,
    )
    await pilot.exec(
      "INSERT INTO invites VALUES('old',?,'b','paused@example.test',9999999999999)",
      bid,
    )
    const old = await pilot.session('owner')
    const before = await pilot.read(bid)
    const inventory = await runImport(src, null, 'inventory')
    assert.deepEqual(inventory.totals, {
      businesses: 2,
      accounts: 2,
      verified: 2,
      clients: 2,
      linkedClients: 1,
      memberships: 3,
    })
    assert.deepEqual(inventory.excluded, { invoices: 2, payments: 1, requests: 1, charges: 1 })
    const trial = await runImport(src, targetName, 'rehearse')
    assert.equal(trial.stage, 'rehearsal rolled back')
    await pilot.exec("UPDATE members SET clientid='wrong' WHERE role='client'")
    await assert.rejects(runImport(src, targetName, 'apply'), /mismatch/)
    await pilot.exec("UPDATE members SET clientid='a' WHERE role='client'")
    const result = await runImport(src, targetName, 'apply')
    assert.equal(result.stage, 'verified')
    assert.deepEqual(result.totals, trial.totals)
    assert.deepEqual(await runImport(src, targetName, 'apply'), result)
    assert.deepEqual(result.live, {
      invoices: 0,
      payments: 0,
      requests: 0,
      walletKobo: 0,
      projects: 1,
      plans: 1,
      services: 1,
    })
    await assert.rejects(runImport(src, targetName, 'rehearse'), /already has/)
    const env = { DATABASE_URL: src, LIVE_DATABASE_NAME: targetName }
    assert.equal(activeDatabase(env), src)
    assert.equal(activeDatabase({ ...env, PAYMENT_MODE: 'live' }), dst)
    assert.throws(() => liveTarget(src, 'other'))
    assert.throws(() => liveTarget(src, 'servicehub_live?x'))
    const paused = await app({ databaseUrl: src, maintenance: true })
    await new Promise((r) => paused.server.listen(0, '127.0.0.1', r))
    const response = await fetch('http://127.0.0.1:' + paused.server.address().port + '/login', {
      method: 'POST',
    })
    await new Promise((r) => paused.server.close(r))
    assert.equal(response.status, 503)
    await assert.rejects(runImport(dst, null, 'inventory'), /marked test/)
    assert.deepEqual(await pilot.read(bid), before)
    assert.equal((await pilot.account(old)).uid, 'owner')
    const live = await app({
      databaseUrl: dst,
      mode: 'live',
      paused: true,
      key: 'sk_live_simulation',
    })
    server = live.server
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const post = async (path, body, token = '', status = 200) => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ paymentUI: 501, ...body }),
      })
      assert.equal(r.status, status)
      return r.json()
    }
    await post('/state', { bid }, old, 401)
    const owner = await post('/login', { email: 'owner@example.test', password })
    const client = await post('/login', { email: 'client@example.test', password })
    assert.equal(owner.verified, true)
    const view = await post('/state', { bid }, owner.token)
    assert.equal(view.state.projects[0].invoices, undefined)
    assert.equal(view.state.plans[0].name, 'Yearly')
    const s = view.state.services[0]
    assert.equal(s.auto, false)
    assert.equal(s.status, 'Suspended')
    assert.equal(s.due, '')
    assert.deepEqual(s.history, [])
    assert.equal(s.lastPayment, undefined)
    assert.equal(
      reminders(view.state, '2030-08-03', () => 'never'),
      false,
    )
    assert.throws(
      () => act(view.state, { role: 'owner' }, 'renew', { id: 'service' }, () => 'never'),
      /unavailable/,
    )
    await assert.rejects(
      runImport(src, targetName, 'apply'),
      /Unexpected transaction or session records/,
    )
    assert.equal(view.state.wallet.net, 0)
    assert.equal(view.state.invoices.length, 0)
    assert.equal(view.state.payments.length, 0)
    assert.equal(view.state.requests.length, 0)
    assert.equal(view.subscription.plan, 'Premium')
    assert.equal(view.subscription.requestAt, 0)
    assert.equal(view.state.clients[1].enabled, false)
    assert.equal(view.checkoutEnabled, false)
    assert.equal((await post('/state', { bid }, client.token)).state.clients.length, 1)
    await post('/state', { bid: other }, owner.token, 423)
    await post('/state', { bid: other }, client.token, 403)
    for (const table of [
      'charges',
      'invites',
      'phones',
      'recovery',
      'admin_sessions',
      'alerts',
      'checkout_routes',
    ])
      assert.equal((await live.store.all('SELECT * FROM ' + table)).length, 0)
  },
)
