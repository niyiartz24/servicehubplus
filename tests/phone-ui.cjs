// Exercise the Android UI against a local API. Android permission and tray APIs are simulated.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
;(async () => {
  const app = (await import('../server/index.js')).app
  let code
  const { server, store } = await app({
    file: ':memory:',
    deliver: async (to, sub, body) => (code = body.match(/\d{8}/)[0]),
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  const native = 'https://app.servicehubplus.invalid'
  await p.route(native + '/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: fs.readFileSync('android/app/src/main/assets/index.html'),
    }),
  )
  await p.route('https://servicehub-plus-free.onrender.com/**', async (route) => {
    const req = route.request()
    const res = await fetch(base + new URL(req.url()).pathname, {
      method: req.method(),
      body: req.postData(),
      headers: {
        'content-type': 'application/json',
        origin: native,
        authorization: req.headers().authorization || '',
      },
    })
    await route.fulfill({
      status: res.status,
      headers: { 'access-control-allow-origin': native, 'content-type': 'application/json' },
      body: await res.text(),
    })
  })
  await p.addInitScript(() => {
    let d = { allowed: false, categories: [] }
    window.HubPhone = {
      status: () => JSON.stringify(d),
      ask: () => {
        d.allowed = true
        setTimeout(() => window.phoneReply('permission', 'yes'), 10)
      },
      save: (s) => {
        d = { ...JSON.parse(s), allowed: true }
        return true
      },
      sample: () => d.allowed,
      delayed: () => d.allowed,
      random: () => crypto.randomUUID(),
      clear: () => {
        d = { allowed: true, categories: [] }
      },
      check: () => {
        d.last = Date.now()
        setTimeout(() => window.phoneReply('checked', ''), 50)
      },
    }
  })
  p.setDefaultTimeout(9000)
  const tap = async (key) => {
    await p
      .locator('[data-act="' + key + '"]')
      .first()
      .click()
    await p.locator('#wait').waitFor({ state: 'hidden' })
  }
  const save = async () => {
    await p.locator('#sheet form .primary').last().click()
    await p.locator('#wait').waitFor({ state: 'hidden' })
  }
  const fill = (k, v) => p.locator('#sheet [name="' + k + '"]').fill(v)
  try {
    await p.goto(native + '/index.html')
    await tap('phone:test')
    await tap('phone:later')
    await tap('connection')
    await save()
    await tap('form:register')
    await fill('name', 'Harbour Studio')
    await fill('email', 'studio@example.test')
    await fill('password', 'SamplePass-4455')
    await save()
    await fill('code', code)
    await save()
    await tap('nav:More')
    await tap('phone:open')
    await save()
    await p.waitForSelector('text=Hourly background checks')
    await p.locator('#toast').waitFor({ state: 'hidden' })
    if (process.env.SCREENSHOT) await p.screenshot({ path: process.env.SCREENSHOT })
    await p.locator('input[value="support"]').uncheck()
    await save()
    const settings = await p.evaluate(() => JSON.parse(window.HubPhone.status()))
    assert.deepEqual(settings.categories, ['billing', 'renewals', 'business'])
    await tap('close')
    const { bid } = await store.get('SELECT bid FROM businesses')
    let id
    await store.transaction(async () => {
      const w = await store.read(bid)
      w.clients.push({ id: 'testclient', email: 'a@example.test', name: 'Example', enabled: true })
      await store.write(w, settings.uid, 'sample')
      const response = await store.mutate(
        { uid: settings.uid },
        bid,
        'invoice',
        { clientId: 'testclient', amount: '15000', due: '2030-01-01', label: 'Maintenance' },
        w.revision,
      )
      id = response.state.invoices[0].id
    })
    const result = await fetch(base + '/phone/feed', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p: settings }),
    })
    const row = (await result.json()).items[0]
    assert.equal(row.record, id)
    await p.evaluate((row) => window.phoneTap(JSON.stringify(row)), row)
    await p.locator('#sheet').getByText('Maintenance').first().waitFor()
    await tap('close')
    await tap('nav:More')
    await tap('phone:open')
    await tap('phone:off')
    assert.equal((await store.all('SELECT * FROM phones')).length, 0)
    assert.deepEqual(errs, [])
    console.log(
      'PASS simulated phone bridge, permission, categories, tap to private invoice and disable',
    )
  } catch (e) {
    console.error(e, errs, (await p.locator('body').innerText()).slice(-540))
    process.exitCode = 1
  } finally {
    await b.close()
    server.close()
  }
})()
