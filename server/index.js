import { activeDatabase } from './target.js'
import { notifications, firebase } from './push.js'
import { verification } from './verification.js'
import { platform, premiumPrice } from './platform.js'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { check, txt, email, stateFor, Problem } from '../shared/model.js'
import { openStore, secret, id, digest } from './store.js'
import { messages, mailer } from './mail.js'
import { pinMode } from './payment-guard.js'
import { paymentConfig } from './payment-config.js'
import { gateway } from './paystack.js'
const derive = promisify(scrypt)
const passwordHash = async (p, s) =>
  await derive(p, s, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
export async function app({
  databaseUrl,
  namespace,
  file = 'servicehub.sqlite',
  key = '',
  mode = 'test',
  paused = true,
  destinations = new Map(),
  http,
  limit = 20,
  deliver = null,
  adminEmail = '',
  approvalRequired = false,
  maintenance = false,
  provider = null,
  cronKey = '',
} = {}) {
  const store = await openStore(file, databaseUrl, namespace)
  try {
    await pinMode(store, mode)
  } catch (error) {
    await store.db.close()
    throw error
  }
  const live = mode === 'live'
  const trusted = adminEmail ? email(adminEmail) : ''
  const proof = verification(store, deliver, trusted)
  const push = notifications(store, trusted, provider, proof)
  const management = platform(store)
  const initialStatus = (a) => (approvalRequired && !proof.isAdmin(a) ? 'Pending' : 'Active')
  const pay = gateway(store, key, http, { mode, paused, destinations })
  const mail = messages(store, deliver)
  const attempts = new Map()
  const authLimit = (ip) => {
    let curr = attempts.get(ip)
    if (!curr || curr.end <= Date.now()) curr = { count: 0, end: Date.now() + 60000 }
    attempts.set(ip, curr)
    check(++curr.count <= limit, 'Please wait a minute before trying again', 429)
  }
  const signed = async (a, bid) => ({
    businesses: await store.list(a.uid),
    verified: await proof.verified(a.uid),
    admin: proof.isAdmin(a),
    email: a.email,
    phone: { uid: a.uid, config: provider?.config || null },
    price: premiumPrice,
    active: bid,
    gateway: !live && pay.enabled,
  })
  const view = async (a, bid) =>
    store.transaction(async () => {
      const { b, who, access } = await store.scope(a.uid, bid)
      return {
        state: stateFor(b, who),
        paymentMode: mode,
        checkoutEnabled: pay.available(bid),
        subscription: who.role === 'owner' ? access : null,
        subscribed: await mail.subscribed(a.uid, bid),
        emailAvailable: !!deliver,
      }
    })
  async function handle(req) {
    check(!maintenance, 'Account upgrade in progress. Please sign in again shortly.', 503)
    check(req.method === 'POST', 'Use POST', 405)
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      check(size <= 65536, 'Request too large', 413)
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks)
    if (req.url === '/paystack/events') {
      await pay.webhook(raw, req.headers['x-paystack-signature'])
      return { ok: true }
    }
    check(req.headers['content-type']?.split(';')[0] === 'application/json', 'Expected JSON', 415)
    const input = JSON.parse(raw)
    check(input && typeof input === 'object')
    const { bid, op, revision, p = {} } = input
    check(p && typeof p === 'object' && !Array.isArray(p))
    if (live && ['/login', '/register', '/signup-code'].includes(req.url))
      check(
        input.paymentUI === 501,
        'Update to ServiceHub+ v0.5.1 or sign in on the web for live payments.',
        426,
      )
    if (req.url === '/signup-code') {
      authLimit(req.socket.remoteAddress)
      const address = email(input.email)
      check(
        !(await store.get('SELECT uid FROM accounts WHERE email=?', address)),
        'Account already exists. Sign in instead.',
        409,
      )
      return proof.send(address, 'signup')
    }
    if (req.url === '/recover' || req.url === '/reset') {
      authLimit(req.socket.remoteAddress)
      if (req.url === '/recover') return mail.begin(input)
      check(
        typeof input.password === 'string' &&
          input.password.length >= 10 &&
          input.password.length <= 128,
        'Use a password with 10 to 128 characters',
      )
      const salt = secret()
      await mail.reset(input, salt, (await passwordHash(input.password, salt)).toString('hex'))
      return { ok: true }
    }
    if (req.url === '/register' || req.url === '/login') {
      authLimit(req.socket.remoteAddress)

      const address = email(input.email)
      check(
        typeof input.password === 'string' &&
          input.password.length >= 10 &&
          input.password.length <= 128,
        'Use a password with 10 to 128 characters',
      )
      const existing = await store.get('SELECT * FROM accounts WHERE email=?', address)
      if (req.url === '/register') {
        check(!existing, 'Account already exists. Sign in to continue.', 409)
        if (!input.invite) txt(input.name, 'Business name', 60)
        check(input.verification, 'Use ServiceHub+ 0.3 or the web app to verify your email.', 400)
        await proof.consume(address, 'signup', input.verification)
      }
      const salt = existing?.salt || secret()
      const hash = await passwordHash(input.password, salt)
      return store.transaction(async () => {
        if (req.url === '/login') {
          check(
            existing &&
              (await store.get(
                'SELECT uid FROM accounts WHERE uid=? AND pwd=?',
                existing.uid,
                existing.pwd,
              )) &&
              timingSafeEqual(hash, Buffer.from(existing.pwd, 'hex')),
            'Check your email and password',
            401,
          )
          return { ...(await signed(existing)), token: await store.session(existing.uid) }
        }
        check(
          !(await store.get('SELECT uid FROM accounts WHERE email=?', address)),
          'Account already exists. Sign in to continue.',
          409,
        )
        const a = { uid: id(), email: address }
        await store.exec(
          'INSERT INTO accounts VALUES(?,?,?,?)',
          a.uid,
          address,
          salt,
          hash.toString('hex'),
        )
        await proof.mark(a.uid)
        const active = input.invite
          ? await store.join(a, txt(input.invite, 'Invitation'))
          : await store.create(a.uid, input.name, initialStatus(a))
        return { ...(await signed(a, active)), token: await store.session(a.uid) }
      })
    }
    const token = (req.headers.authorization || '').replace(/^Bearer /, '')
    if (req.url === '/jobs/reminders') {
      check(
        cronKey.length >= 32 &&
          timingSafeEqual(Buffer.from(digest(token)), Buffer.from(digest(cronKey))),
        'Scheduler authentication required',
        403,
      )
      return push.schedule()
    }
    if (req.url === '/phone/feed') return push.poll(p)
    const a = await store.account(token)
    if (req.url === '/phone') return push.register(a, token, p)
    if (req.url === '/logout') {
      await store.exec('DELETE FROM sessions WHERE hash=?', digest(token))
      return { ok: true }
    }
    if (req.url === '/me') return signed(a)
    if (req.url === '/email-code' || req.url === '/admin-code') {
      authLimit(req.socket.remoteAddress)
      if (req.url === '/admin-code') {
        check(proof.isAdmin(a), 'Administrator access required.', 403)
        return proof.send(a.email, 'admin/' + digest(token))
      }
      return proof.send(a.email, 'existing/' + a.uid)
    }
    if (req.url === '/confirm-email') {
      authLimit(req.socket.remoteAddress)
      await proof.consume(a.email, 'existing/' + a.uid, input.code)
      await proof.mark(a.uid)
      return signed(a)
    }
    if (req.url === '/admin-unlock') {
      authLimit(req.socket.remoteAddress)
      return proof.unlock(a, token, input.code)
    }
    if (req.url === '/admin' || req.url === '/admin-action') {
      await proof.admin(a, token)
      return req.url === '/admin' ? management.summary() : management.manage(a, bid, p)
    }
    if (req.url === '/new') {
      check(await proof.verified(a.uid), 'Verify your email under More first.', 403)
      check(
        (await store.list(a.uid)).some((w) => w.role === 'owner'),
        'Only an owner can start a new business',
        403,
      )
      return store.transaction(async () =>
        signed(a, await store.create(a.uid, input.name, initialStatus(a))),
      )
    }
    if (req.url === '/join')
      return store.transaction(async () =>
        signed(a, await store.join(a, txt(input.invite, 'Invitation'))),
      )
    check(typeof bid === 'string', 'Choose a business')
    if (req.url === '/subscription') {
      check(await proof.verified(a.uid), 'Verify your email under More first.', 403)
      await management.subscribe(a, bid, p)
      return view(a, bid)
    }
    if (req.url === '/emails') {
      await store.transaction(async () => mail.set(a.uid, bid, p.enabled))
      return view(a, bid)
    }
    if (req.url === '/state') {
      check(
        !live || input.paymentUI === 501,
        'Update ServiceHub+ to v0.5.1 or use the web portal for live payments.',
        426,
      )
      return view(a, bid)
    }
    if (req.url === '/verify') {
      const selected = (await view(a, bid)).state.payments.find(
        (r) => r.id === p.id && r.route === 'Wallet',
      )
      check(selected, 'Payment not found', 404)
      await pay.verify(selected.ref)
      return view(a, bid)
    }
    check(req.url === '/action', 'Unknown route', 404)
    check(typeof op === 'string' && op === op.trim(), 'Invalid action')
    if (live) {
      check(
        input.paymentUI === 501,
        'Update ServiceHub+ to v0.5.1 or open the current web app.',
        426,
      )
      check(
        !['transfer', 'confirm', 'reject', 'settle'].includes(op),
        'Direct bank review and settlement requests are unavailable for live checkout.',
        403,
      )
      if (op === 'settings')
        check(p.route === 'Wallet', 'Use Wallet for verified Paystack payments.', 409)
      if (op === 'checkout') {
        check(input.confirmLive === true, 'Confirm real payment in your invoice first.', 409)
        check(await proof.verified(a.uid), 'Verify your email first.', 403)
      }
    }
    if (op === 'checkout') pay.ready(bid)
    const { state, code, charge } = await store.transaction(async () =>
      store.mutate(
        a,
        bid,
        txt(op, 'Action', 50),
        p,
        revision,
        live ? destinations.get(bid) || null : undefined,
      ),
    )
    if (charge) return { ...(await view(a, bid)), url: await pay.start(charge) }
    return { state, code, paymentMode: mode, checkoutEnabled: pay.available(bid) }
  }
  let lastActivity = 0
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET' && req.url === '/payment-status') {
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          version: '0.5.1',
          maintenance,
          mode,
          liveCheckout: live && !paused && pay.enabled && destinations.size > 0,
        }),
      )
      return
    }
    if (req.method === 'GET' && req.url === '/healthz') {
      res.setHeader('Content-Type', 'application/json')
      // Process health is independent of an idle database. Schema setup runs before listen.
      res.end('{"ok":true}')
      return
    }
    if (req.headers.origin === 'https://app.servicehubplus.invalid') {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
      if (req.method === 'OPTIONS') {
        res.writeHead(204)
        res.end()
        return
      }
    }
    if (req.method === 'GET' && req.url === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cache-Control', 'no-store')
      try {
        res.end(readFileSync(new URL('../android/app/src/main/assets/index.html', import.meta.url)))
      } catch {
        res.writeHead(503)
        res.end('Run npm run build to generate the app.')
      }
      return
    }
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const result = await handle(req)
      lastActivity = Date.now()
      if (provider && req.url !== '/jobs/reminders')
        push.flush().catch(() => console.warn('Phone alert queue deferred'))
      res.end(JSON.stringify(result))
    } catch (error) {
      const known = error instanceof Problem
      res.statusCode = known ? error.status : error instanceof SyntaxError ? 400 : 500
      if (res.statusCode === 500) console.error('Server error', error.code || error.name)
      res.end(
        JSON.stringify({
          error: known
            ? error.message
            : res.statusCode === 400
              ? 'Malformed request'
              : 'Unable to process this request',
        }),
      )
    }
  })
  const timer = setInterval(() => {
    for (const [k, v] of attempts) if (v.end < Date.now()) attempts.delete(k)
  }, 300000)
  timer.unref()
  const emailTimer =
    deliver &&
    !maintenance &&
    setInterval(
      () =>
        Date.now() - lastActivity < 90000 &&
        mail.flush().catch(() => console.error('Mail processing failed')),
      30000,
    )
  emailTimer?.unref()
  server.on('close', () => {
    clearInterval(timer)
    clearInterval(emailTimer)
    store.db.close()
  })
  return { server, store, mail, push }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.umask(0o077)
  if (
    (process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') &&
    !process.env.DATABASE_URL
  )
    throw Error('Set DATABASE_URL from the Neon Connect panel before deploying.')
  if (
    (process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') &&
    (!process.env.SUPER_ADMIN_EMAIL?.trim() ||
      !process.env.RESEND_API_KEY?.trim() ||
      !process.env.EMAIL_FROM?.trim())
  )
    throw Error('Configure SUPER_ADMIN_EMAIL, RESEND_API_KEY and EMAIL_FROM before upgrading.')
  if (process.env.APPROVAL_MODE && !['auto', 'manual'].includes(process.env.APPROVAL_MODE))
    throw Error('Use auto or manual for APPROVAL_MODE.')
  const localMail =
    process.env.LOCAL_MAIL === 'console' &&
    process.env.NODE_ENV !== 'production' &&
    process.env.RENDER !== 'true' &&
    (process.env.HOST || '127.0.0.1') === '127.0.0.1' &&
    !process.env.DATABASE_URL
  const config = paymentConfig()
  const maintenance = process.env.MIGRATION_PAUSE === 'true'
  const action = process.env.ACCOUNT_IMPORT || 'off'
  if (action !== 'off') {
    if (config.mode !== 'test' || (action === 'apply' && !maintenance))
      throw Error('Import requires pilot mode and a write pause for apply')
    if (action === 'rehearse') {
      paymentConfig({ ...process.env, PAYMENT_MODE: 'live', LIVE_CHECKOUT_ENABLED: 'false' })
    }
    const { runImport, safeFailure } = await import('./migrate-accounts.js')
    try {
      const report = await runImport(
        process.env.DATABASE_URL,
        process.env.LIVE_DATABASE_NAME,
        action,
      )
      console.log('ServiceHub import', JSON.stringify(report))
    } catch (e) {
      console.error('ServiceHub import stopped', safeFailure(e))
      process.exit(1)
    }
  }
  const { server } = await app({
    databaseUrl: activeDatabase(),
    maintenance,
    adminEmail: process.env.SUPER_ADMIN_EMAIL,
    provider: firebase(),
    cronKey: process.env.REMINDER_JOB_KEY || '',
    approvalRequired: process.env.APPROVAL_MODE === 'manual',
    file: process.env.DB_FILE,
    ...config,
    deliver: localMail
      ? async (to, subject, body) => console.log('[LOCAL MAIL]', to, subject, body)
      : mailer({ key: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM }),
  })
  const host = process.env.HOST || '127.0.0.1',
    port = Number(process.env.PORT || 4780)
  process.once('SIGTERM', () => server.close())
  server.listen(port, host, () => console.log('ServiceHub+ API on ' + host + ' port ' + port))
}
