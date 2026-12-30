const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright'),
  assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH })
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  p.setDefaultTimeout(10000)
  const errs = []
  p.on('pageerror', (e) => {
    errs.push(e)
    console.log(e)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 200))
  })
  const tap = async (k) => {
    await p
      .locator('[data-act="' + k + '"]')
      .first()
      .click()
    await p.waitForSelector('#wait', { state: 'hidden' })
  }
  const fill = (k, v) =>
    p
      .locator('[name="' + k + '"]')
      .last()
      .fill(v)
  const save = async () => {
    await p.locator('form .primary').last().click()
    await p.waitForSelector('#wait', { state: 'hidden' })
  }
  const text = () => p.locator('body').innerText()
  const act = () =>
    p
      .locator('button:visible')
      .evaluateAll((els) => els.map((e) => e.dataset.act + ' ' + e.innerText.replaceAll('\n', ' ')))
  try {
    await p.goto(pathToFileURL('android/app/src/main/assets/index.html').href)
    await p.waitForSelector('#top button')

    await tap('switch')
    const first = async (prefix) =>
      tap(
        await p
          .locator('[data-act^="' + prefix + '"]')
          .first()
          .getAttribute('data-act'),
      )
    await first('load:D00001client')

    await tap('detail:Invoices:D0001H')
    await first('run:checkout')
    assert.match(await text(), /₦35,000/)
    await tap('switch')
    await first('load:D00001owner')
    await tap('nav:Wallet')
    assert.match(await text(), /₦141,075/)
    await tap('form:settle')
    await fill('amount', '5000')
    await save()
    assert.match(await text(), /Requested/)
    await tap('switch')
    await first('load:D0001Vowner')
    await first('detail:Payments:')
    await first('ask:confirm:')
    await first('run:confirm:')
    await tap('nav:Wallet')
    assert.match(await text(), /₦0\b/)
    await p.reload()
    await p.waitForSelector('#top button')
    assert.match(await text(), /Cedar Digital/)
    assert.doesNotMatch(await text(), /Review bank transfer/)
    await tap('switch')
    await tap('form:new')
    await fill('name', 'Smart')
    await save()
    await tap('form:client')
    await fill('name', 'Brand')
    await fill('email', 'brand@example.test')
    await save()
    for (const k of ['Projects', 'Plans', 'Services']) {
      await tap('nav:More')
      await tap('nav:' + k)
      await first('form:')
      if (k !== 'Services') await fill('name', 'New ' + k)
      if (k === 'Plans') await fill('amount', '2000')
      await save()
      assert(!(await p.locator('#shade').isVisible()))
    }
    await first('detail:Services:')
    await first('run:renew:')
    await first('run:checkout:')
    await tap('nav:Wallet')
    assert.match(await text(), /₦1,980/)
    console.log('Demo cash, bank, reservations, persistence and full setup OK')
    const { app } = await import('../server/index.js')
    const codes = new Map()
    const { server } = await app({
      file: ':memory:',
      adminEmail: 'owner@example.test',
      deliver: async (to, sub, body) => codes.set(to, body.match(/\d{8}/)[0]),
      databaseUrl: process.env.TEST_DATABASE_URL,
      namespace: 'servicehub_test_' + require('node:crypto').randomBytes(10).toString('hex'),
    })
    server.unref()
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const host = 'http://127.0.0.1:' + server.address().port + '/'
    await p.goto(host)
    await p.waitForSelector('form[data-form=login]')
    async function login(op, email) {
      assert.doesNotMatch(await text(), /Indigo Works/)
      await tap('form:' + op)
      await fill('email', email)
      await fill('password', 'only-for-test-378')
    }
    await login('register', 'owner@example.test')
    await fill('name', 'Biz')
    await save()
    await fill('code', codes.get('owner@example.test'))
    await save()
    await tap('nav:More')
    await tap('subscription')
    assert.match(await text(), /₦4,500/)
    await tap('billing:request')
    assert.match(await text(), /Awaiting review/)
    await tap('close')
    await tap('admin')
    await tap('resend:admin')
    await fill('code', codes.get('owner@example.test'))
    await save()
    await tap('group:Requests')
    await first('business:')
    await first('decide:grant:')
    await save()
    await tap('close')
    await tap('subscription')
    assert.match(await text(), /Access until/)
    await tap('close')
    await tap('admin')
    await first('business:')
    await first('decide:suspend:')
    await fill('reason', 'Example note')
    await save()
    await tap('close')
    assert.match(await text(), /Example note/)
    await tap('admin')
    await first('business:')
    await first('decide:restore:')
    await save()
    await tap('close')
    console.log('Owner verification, Premium request, approval, suspension, restoration OK')
    await p.reload()
    await fill('email', 'owner@example.test')
    await fill('password', 'only-for-test-378')
    await save()
    await tap('form:client')
    await fill('name', 'Alice')
    await fill('email', 'a@example.test')
    await save()
    await first('detail:Clients:')
    await first('run:invite:')
    const code = await p.locator('textarea').inputValue()
    await tap('close')
    await tap('nav:Home')
    await tap('form:invoice')
    await fill('label', 'Web services')
    await fill('amount', '22000')
    await save()
    await tap('close')
    await tap('nav:More')
    await tap('logout')
    await login('accept', 'a@example.test')
    await fill('invite', code)
    await save()
    await fill('code', codes.get('a@example.test'))
    await save()
    assert.match(await text(), /Web services/)
    assert.doesNotMatch(await text(), /Wallet/)
    await tap('form:ticket')
    await fill('title', 'Issue')
    await fill('text', 'Test reply')
    await save()
    assert.match(await text(), /Issue/)
    console.log('Connected owner, invoice, client invitation, ticket OK')
    server.close()
    assert.equal(errs.length, 0)
  } catch (e) {
    console.error(e, (await text()).slice(-600))
    process.exitCode = 1
  } finally {
    await b.close()
  }
})()
