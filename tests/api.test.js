import { testDb } from './database.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { app } from '../server/index.js'
import { id } from '../server/store.js'
import { review, today, offset, next, ledger, reminders } from '../shared/model.js'
import { sandbox } from '../shared/demo.js'
const password = 'demo-password-42'
const key = 'sk_test_sandbox'
async function fixture(t, deliver = null, options = {}) {
  const gateway = { data: {}, transactions: [] }
  const http = async (url, params) => {
    if (url.includes('/subaccount/')) return Response.json({ status: true, data: gateway.sub })
    if (url.endsWith('/initialize')) {
      const req = JSON.parse(params.body)
      gateway.transactions.push(req)
      return Response.json({
        status: true,
        data: { reference: req.reference, authorization_url: 'https://checkout.paystack.com/demo' },
      })
    }
    return Response.json({ status: true, data: gateway.data })
  }
  const codes = new Map()
  const { server, store, mail } = await app({
    ...(await testDb(t)),
    file: ':memory:',
    key,
    http,
    limit: 100,
    ...options,
    deliver: async (...args) => {
      if (args[1].includes('verification code')) codes.set(args[0], args[2].match(/\d{8}/)[0])
      else if (deliver) await deliver(...args)
    },
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  async function call(route, p = {}, token = '', status = 200, headers = {}) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + token, ...headers },
      body: JSON.stringify(
        options.mode === 'live' && route !== '/paystack/events'
          ? { paymentUI: 501, confirmLive: true, ...p }
          : p,
      ),
    })
    const json = await res.json()
    assert.ok(
      [status].flat().includes(res.status),
      route + ' ' + (p.op || '') + ' ' + (json.error || ''),
    )
    return json
  }
  const register = async (email, invite, status) => {
    await call('/signup-code', { email })
    return call(
      '/register',
      { email, password, name: 'Test studio', invite, verification: codes.get(email) },
      '',
      status,
    )
  }
  const alice = await register('alice@example.test')
  const bid = alice.active
  const state = async (token = alice.token, b = bid) =>
    (await call('/state', { bid: b }, token)).state
  async function act(op, p, token = alice.token, status = 200, b = bid) {
    const before = await state(token, b)
    return call('/action', { bid: b, revision: before.revision, op, p }, token, status)
  }
  const c = (
    await act('client', {
      name: 'First',
      email: 'first@example.test',
      internal: 'private owner note',
    })
  ).state.clients[0]
  const code = (await act('invite', { id: c.id })).code
  const first = await register(c.email, code)
  const clientId = c.id
  const projectId = (await act('project', { clientId, name: 'Web' })).state.projects[0].id
  const planId = (
    await act('plan', { name: 'Hosting', type: 'Hosting', amount: '1000', cycle: 'Monthly' })
  ).state.plans[0].id
  const serviceId = (
    await act('assign', {
      projectId,
      planId,
      internal: 'private',
      provider: 'secret provider',
      due: today(),
    })
  ).state.services[0].id
  return {
    mail,
    alice,
    first,
    call,
    bid,
    state,
    act,
    register,
    code,
    store,
    gateway,
    serviceId,
    clientId,
    projectId,
    planId,
  }
}
const bank = {
  name: 'Studio',
  route: 'Bank',
  bank: 'Example bank',
  number: '0001234567',
  holder: 'Studio Ltd',
  tax: '2.5',
}
test('Membership and client scoping are enforced at the API, including write attempts', async (t) => {
  const { alice, first, call, bid, state, act, register, code, clientId } = await fixture(t)
  const other = await register('second@example.test')
  await call('/state', { bid }, other.token, 403)
  await call('/action', { bid, op: 'client', p: { name: 'X' }, revision: 0 }, other.token, 403)
  await call('/state', { bid: other.active }, alice.token, 403)
  await call('/join', { invite: code }, other.token, 403)
  await call('/state', { bid }, '', 401)
  await act('plan', { name: 'x' }, first.token, 403)
  await act('settings', bank, first.token, 403)
  await act('settle', { amount: 100 }, first.token, 403)
  const c2 = (await act('client', { name: 'Second', email: 'client2@example.test' })).state
    .clients[0]
  const invitation = (await act('invite', { id: c2.id })).code
  await register('wrong@example.test', invitation, 403)
  await act('project', { name: 'Other project', clientId: c2.id })
  const i = (
    await act('invoice', { clientId: c2.id, label: 'Other invoice', amount: '2000', due: today() })
  ).state.invoices[0]
  await act('checkout', { id: i.id }, first.token, 404)
  const ticket = (
    await act('ticket', { clientId: c2.id, title: 'First question', text: 'Hello' }, first.token)
  ).state.tickets[0]
  assert.equal(ticket.clientId, clientId)
  await act('reply', { id: ticket.id, text: 'internal detail', internal: true })
  const view = await state(first.token)
  assert.equal(view.tickets[0].messages.length, 1)
  assert.equal(view.clients.length, 1)
  assert.equal(view.projects.length, 1)
  assert.equal(view.invoices.length, 0)
  for (const key of ['account', 'wallet', 'requests', 'tax']) assert.ok(!(key in view))
  assert.doesNotMatch(
    JSON.stringify(view),
    /secret provider|internal detail|Other invoice|private owner|Other project|client2/,
  )
  await act('toggleClient', { id: clientId })
  await call('/state', { bid }, first.token, 403)
  await act('toggleClient', { id: clientId })
  await call('/logout', {}, first.token)
  await call('/state', { bid }, first.token, 401)
})
test('Invoices snapshot bank details, protect direct confirmation and renew exactly once', async (t) => {
  const { first, act, serviceId, state } = await fixture(t)
  await act('settings', bank)
  const i = (await act('renew', { id: serviceId }, first.token)).state.invoices[0]
  assert.equal(i.amount, 102500)
  await act('renew', { id: serviceId }, first.token, 400)
  await act('settings', { ...bank, number: '0009998887', route: 'Wallet' })
  assert.equal((await state(first.token)).invoices[0].account.number, bank.number)
  await act('checkout', { id: i.id }, first.token, 400)
  const p = (await act('transfer', { id: i.id, reference: 'xyz' }, first.token)).state.payments[0]
  await act('transfer', { id: i.id, reference: 'xyz2' }, first.token, 409)
  await act('confirm', { id: p.id }, first.token, 403)
  await act('reject', { id: p.id })
  const p2 = (await act('transfer', { id: i.id, reference: 'xyz2' }, first.token)).state.payments[0]
  const v = (await act('confirm', { id: p2.id })).state
  assert.equal(v.wallet.net, 0)
  assert.equal(v.invoices[0].status, 'Paid')
  assert.equal(v.services[0].due, next(today(), 'Monthly'))
  await act('confirm', { id: p2.id }, undefined, 409)
  await act('transfer', { id: i.id, reference: 'wrong' }, first.token, 409)
})
test('Paystack is verified server-side, signed retries are idempotent, reservations never double-spend', async (t) => {
  const { first, act, serviceId, state, call, store, alice, gateway, bid } = await fixture(t)
  await act('settings', { ...bank, route: 'Wallet', tax: '0' })
  const i = (await act('renew', { id: serviceId }, first.token)).state.invoices[0]
  const { url, state: before } = await act('checkout', { id: i.id }, first.token)
  assert.equal(url, 'https://checkout.paystack.com/demo')
  const p = before.payments[0]
  await act('checkout', { id: i.id }, first.token)
  assert.equal(gateway.transactions.length, 1)
  assert.equal(gateway.transactions[0].amount, 100000)
  await act('confirm', { id: p.id }, undefined, 409)
  const good = {
    reference: p.ref,
    currency: 'NGN',
    domain: 'test',
    amount: p.amount,
    fees: 1500,
    status: 'success',
  }
  for (const diff of [
    { amount: 1 },
    { reference: 'wrong' },
    { currency: 'USD' },
    { fees: null },
    { domain: 'live' },
    { status: 'pending' },
  ]) {
    gateway.data = { ...good, ...diff }
    await call('/verify', { bid, p: { id: p.id } }, first.token, 409)
  }
  assert.equal((await state()).wallet.net, 0)
  gateway.data = good
  const event = { event: 'charge.success', data: { reference: p.ref } }
  await call('/paystack/events', event, '', 401)
  const sig = createHmac('sha512', key).update(JSON.stringify(event)).digest('hex')
  for (let i = 0; i < 2; i++)
    await call('/paystack/events', event, '', 200, { 'x-paystack-signature': sig })
  await call('/verify', { bid, p: { id: p.id } }, first.token)
  const v = await state()
  assert.equal(v.wallet.available, 98500)
  assert.equal(v.services[0].history.filter((x) => x.action.startsWith('Paid')).length, 1)
  const r = { revision: v.revision, op: 'settle', p: { amount: '900' }, bid }
  const a = await call('/action', r, alice.token)
  await call('/action', r, alice.token, 409)
  await act('settle', { amount: '86' }, undefined, 409)
  assert.equal(a.state.wallet.available, 8500)
  const requestId = a.state.requests[0].id
  const decide = (requestId, status, reference) =>
    store.transaction(async () => {
      const b = await store.read(bid)
      review(b, { requestId, status, reference }, id)
      await store.write(b, 'review', status)
    })
  await assert.rejects(() => decide(requestId, 'Settled', 'abc'))
  await decide(requestId, 'Rejected')
  assert.equal((await state()).wallet.available, 98500)
  const second = (await act('settle', { amount: '985' })).state.requests[0]
  await decide(second.id, 'Processing')
  await decide(second.id, 'Settled', 'testRef')
  assert.equal((await state()).wallet.available, 0)
  await assert.rejects(() => decide(second.id, 'Settled', 'testRef'))
})
test('Scheduled invoices are deduplicated, pricing is independent, and transactions roll back', async (t) => {
  const { act, serviceId, planId, store, bid, state } = await fixture(t)
  await act('plan', {
    id: planId,
    name: 'Hosting',
    type: 'Hosting',
    amount: '2000',
    cycle: 'Monthly',
  })
  const b = await state()
  assert.equal(b.services[0].amount, 100000)
  await act('settings', { name: 'Wrong', tax: 4, route: 'Bank' }, undefined, 400)
  assert.equal((await state()).name, 'Test studio')
  await act('service', { ...b.services[0], id: serviceId, amount: '1000', auto: true })
  await store.tick()
  await store.tick()
  assert.equal((await state()).invoices.length, 1)
  const snapshot = await store.read(bid)
  reminders(snapshot, offset(today(), 1), id)
  assert.equal(snapshot.services[0].status, 'Expired')
  assert.equal(snapshot.invoices[0].status, 'Overdue')
  assert.equal(snapshot.invoices.length, 1)
  assert.equal(next('2028-01-31', 'Monthly'), '2028-02-29')
  assert.equal(next('2028-02-29', 'Yearly'), '2029-02-28')
})
test('Demo isolates the two businesses and client profiles', () => {
  const demo = sandbox(),
    [a, c] = demo.businesses,
    b = demo.businesses.find((w) => w.role === 'owner' && w.bid !== a.bid)
  const first = demo.call(a.id).state
  demo.call(a.id, 'settle', { amount: '100' })
  assert.equal(demo.call(b.id).state.wallet.available, 0)
  assert.equal(demo.call(a.id).state.wallet.available, first.wallet.available - 10000)
  assert.equal(demo.call(c.id).state.wallet, undefined)
  assert.throws(() => demo.call(c.id, 'settings', bank))
})
test('Lookup, opt-in mail and password recovery are scoped and reset codes are single use', async (t) => {
  const inbox = []
  const { mail, first, alice, call, bid, act, serviceId } = await fixture(t, async (...args) =>
    inbox.push(args),
  )
  await call('/recover', { lookup: 'Web', email: 'missing@example.test' })
  assert.equal(inbox.length, 0)
  await call('/recover', { lookup: 'Web', email: 'first@example.test' })
  assert.equal(inbox.length, 1)
  await call('/emails', { bid, p: { enabled: true } }, first.token)
  await act('settings', bank)
  await act('renew', { id: serviceId }, first.token)
  await mail.flush()
  assert.equal(inbox.length, 2)
  assert.equal(inbox[1][0], 'first@example.test')
  assert.match(inbox[1][1], /Invoices/)
  await call('/recover', { email: 'alice@example.test' })
  const code = inbox.at(-1)[2].split('\n').at(-1)
  await call('/reset', { code, password: 'new-test-password' })
  await call('/reset', { code, password: 'another-password' }, '', 400)
  await call('/state', { bid }, alice.token, 401)
  await call('/login', { email: 'alice@example.test', password }, '', 401)
  const next = await call('/login', { email: 'alice@example.test', password: 'new-test-password' })
  assert.equal(next.businesses[0].id, bid)
})
test('One owner can create a second business without sharing invoices, settings or members', async (t) => {
  const { alice, bid, first, state, call, act } = await fixture(t)
  await act('settings', bank)
  const other = await call('/new', { name: 'Second team' }, alice.token)
  assert.equal(other.businesses.length, 2)
  const separate = await state(alice.token, other.active)
  assert.equal(separate.account, null)
  assert.equal(separate.clients.length, 0)
  assert.notEqual(other.active, bid)
  await call('/state', { bid: other.active }, first.token, 403)
  const demo = sandbox()
  const k = demo.add('New shop')
  assert.equal(demo.call(k).state.name, 'New shop')
  assert.equal(demo.call(k).state.clients.length, 0)
})
test('A client can request a domain and the owner can bill it to the correct client', async (t) => {
  const { act, first, clientId, state } = await fixture(t)
  await act('domain', { name: 'demo.example' }, first.token)
  const d = (await state()).domains[0]
  await act('domainStatus', { id: d.id, status: 'Purchased' }, first.token, 403)
  await act('domainStatus', { id: d.id, status: 'Payment pending', amount: '15000' })
  const v = await state(first.token)
  assert.equal(v.invoices[0].clientId, clientId)
  assert.equal(v.invoices[0].amount, 1500000)
  await act('domainStatus', { id: d.id, status: 'Payment pending', amount: '1000' }, undefined, 400)
  await act('cancel', { id: v.invoices[0].id })
  assert.equal((await state()).domains[0].status, 'Available')
})
test('Concurrent edits cannot overwrite each other at the same revision', async (t) => {
  const { state, call, bid, alice } = await fixture(t)
  const revision = (await state()).revision
  const write = (name) =>
    call(
      '/action',
      { bid, revision, op: 'client', p: { name, email: name + '@example.test' } },
      alice.token,
      [200, 409],
    )
  const results = await Promise.all([write('morning'), write('evening')])
  assert.equal(results.filter((v) => v.state).length, 1)
  assert.equal(results.filter((v) => v.error).length, 1)
  const updated = await state()
  assert.equal(updated.revision, revision + 1)
  assert.equal(updated.clients.filter((c) => ['morning', 'evening'].includes(c.name)).length, 1)
})
test('Live invoices require a matching verified beneficiary, the current UI and the correct client', async (t) => {
  const destinations = new Map()
  const key = 'sk_live_simulation'
  const { first, alice, act, serviceId, call, bid, gateway, state } = await fixture(t, null, {
    key,
    mode: 'live',
    paused: false,
    destinations,
  })
  const i = (await act('renew', { id: serviceId }, first.token)).state.invoices[0]
  const p = { id: i.id, amount: 1, subaccount: 'ACCT_attacker' }
  await call('/state', { bid, paymentUI: null }, first.token, 426)
  await act('checkout', p, first.token, 503)
  destinations.set(bid, 'ACCT_expected')
  await call('/action', { bid, op: 'checkout', p, paymentUI: null }, first.token, 426)
  await call('/action', { bid, op: 'checkout', p, confirmLive: false }, first.token, 409)
  await act('settle', { amount: '1' }, alice.token, 403)
  await act(' settle', { amount: '1' }, alice.token, 400)
  await act('transfer', { id: i.id, reference: 'x' }, first.token, 403)
  await act('checkout', p, alice.token, 403)
  gateway.sub = {
    domain: 'live',
    active: true,
    is_verified: false,
    subaccount_code: 'ACCT_expected',
    percentage_charge: 0,
  }
  await act('checkout', p, first.token, 409)
  assert.equal(gateway.transactions.length, 0)
  gateway.sub.is_verified = true
  const result = await act('checkout', p, first.token)
  assert.equal(result.paymentMode, 'live')
  const payment = result.state.payments[0],
    ref = payment.ref
  assert.deepEqual(gateway.transactions, [
    {
      email: 'first@example.test',
      amount: i.amount,
      currency: 'NGN',
      reference: ref,
      bearer: 'subaccount',
      transaction_charge: 1000,
      subaccount: 'ACCT_expected',
    },
  ])
  destinations.set(bid, 'ACCT_changed')
  await act('checkout', p, first.token, 409)
  destinations.delete(bid)
  const good = {
    domain: 'live',
    status: 'success',
    currency: 'NGN',
    amount: i.amount,
    reference: ref,
    fees: 1500,
    customer: { email: 'first@example.test' },
    subaccount: { subaccount_code: 'ACCT_expected' },
  }
  for (const delta of [
    { domain: 'test' },
    { amount: 10 },
    { fees: -1 },
    { currency: 'USD' },
    { customer: {} },
    { subaccount: null },
    { transaction_charge: 0 },
    { fees: i.amount },
    { subaccount: 'ACCT_other' },
  ]) {
    gateway.data = { ...good, ...delta }
    await call('/verify', { bid, p: { id: payment.id } }, first.token, 409)
  }
  assert.equal((await state()).wallet.net, 0)
  gateway.data = good
  const event = { event: 'charge.success', data: { reference: ref } }
  const sign = (k) => createHmac('sha512', k).update(JSON.stringify(event)).digest('hex')
  await call('/paystack/events', event, '', 401, {
    'x-paystack-signature': sign('sk_test_sandbox'),
  })
  await Promise.all(
    [1, 2].map(() =>
      call('/paystack/events', event, '', 200, { 'x-paystack-signature': sign(key) }),
    ),
  )
  const after = await state()
  assert.equal(after.wallet.net, i.amount - 1500 - 1000)
  assert.equal(after.wallet.commission, 1000)
  assert.equal(after.wallet.fees, 1500)
  assert.equal(after.payments[0].checkoutPlan, 'Free')
  assert.equal(payment.commission, undefined)
  assert.equal(payment.checkoutPlan, undefined)
  assert.equal(after.invoices[0].status, 'Paid')
  assert.equal(after.services[0].history.filter((e) => e.action.startsWith('Paid')).length, 1)
  assert.equal(after.events[0].headline, 'Payment confirmed')
})

test('Commission uses the plan at initial checkout, rounds in kobo and never increases the invoice', async (t) => {
  const destinations = new Map()
  const { first, act, call, clientId, store, bid, gateway, state } = await fixture(t, null, {
    key: 'sk_live_simulation',
    mode: 'live',
    paused: false,
    destinations,
  })
  destinations.set(bid, 'ACCT_expected')
  gateway.sub = {
    domain: 'live',
    active: true,
    is_verified: true,
    subaccount_code: 'ACCT_expected',
    percentage_charge: 0,
  }
  const setPremium = async (time) =>
    store.exec("UPDATE business_access SET tier='Premium',until_ms=? WHERE bid=?", time, bid)
  const invoice = async (amount) =>
    (await act('invoice', { amount, label: 'Renewal', due: today(), clientId })).state.invoices[0]
  const pay = async (i) =>
    (await act('checkout', { id: i.id, commission: 0, checkoutPlan: 'Premium' }, first.token)).state
      .payments[0]
  const verify = async (p, commission) => {
    gateway.data = {
      domain: 'live',
      reference: p.ref,
      currency: 'NGN',
      amount: p.amount,
      fees: 150,
      status: 'success',
      transaction_charge: commission,
      customer: { email: 'first@example.test' },
      subaccount: 'ACCT_expected',
    }
    await call('/verify', { bid, p: { id: p.id } }, first.token)
  }
  const a = await invoice('1000.50')
  const firstPay = await pay(a)
  assert.equal(gateway.transactions[0].amount, 100050)
  assert.equal(gateway.transactions[0].transaction_charge, 1001)
  await setPremium(Date.now() + 86400000)
  assert.equal((await pay(a)).ref, firstPay.ref)
  assert.equal(gateway.transactions.length, 1)
  await verify(firstPay, 1001)
  const b = await invoice('1000.50')
  const secondPay = await pay(b)
  assert.equal(gateway.transactions[1].transaction_charge, 0)
  await setPremium(Date.now() - 1)
  await verify(secondPay, 0)
  await pay(await invoice('1000.49'))
  assert.equal(gateway.transactions[2].transaction_charge, 1000)
  const ledger = (await state()).wallet
  assert.equal(ledger.commission, 1001)
  assert.equal(ledger.fees, 300)
  assert.equal(ledger.net, 200100 - 300 - 1001)
})

test('Live checkout pause denies new payments even with a configured destination', async (t) => {
  const destinations = new Map()
  const { bid, first, serviceId, act, gateway, call } = await fixture(t, null, {
    mode: 'live',
    key: 'sk_live_mock',
    paused: true,
    destinations,
  })
  destinations.set(bid, 'ACCT_test')
  const i = (await act('renew', { id: serviceId }, first.token)).state.invoices[0]
  await call('/state', { bid, paymentUI: 5 }, first.token, 426)
  await act('checkout', { id: i.id }, first.token, 503)
  assert.equal(gateway.transactions.length, 0)
})
