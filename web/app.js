const $ = (id) => document.getElementById(id)
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  )
const icons = {
  Home: 'M3 10 12 3 21 10V21H15V14H9V21H3Z',
  Clients:
    'M3 21V18Q3 14 8 14H11Q16 14 16 18V21M13 7A4 4 0 1 1 5 7 4 4 0 1 1 13 7M17 4Q22 7 17 10M18 14Q22 15 21 20',
  add: 'M2 21V19Q2 15 7 15H11Q16 15 16 19V21M13 7A4 4 0 1 1 5 7 4 4 0 1 1 13 7M19 9V15M16 12H22',
  Invoices: 'M8 3H16L21 8V16Q21 18 19 18H10Q8 18 8 16ZM16 3V9H21M4 7V19Q4 22 7 22H16',
  Wallet:
    'M20 7H5A2 2 0 1 1 5 3H18V7M3 5V18Q3 21 6 21H20V7M21 11H16A3 3 0 0 0 16 17H21ZM16 14H16.1',
  More: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
  Services: 'M2 7 12 2 22 7 12 12ZM2 12 12 17 22 12M2 17 12 22 22 17',
  Support: 'M3 15V11A9 9 0 0 1 21 11V17Q21 20 18 20H16V12H21M3 12H8V20H6Q3 20 3 17Z',
  Payments:
    'M5 2H19V22L15 20 12 22 9 20 5 22ZM15 7H10A2 2 0 0 0 10 11H14A2 2 0 0 1 14 15H9M12 5V17',
  Domains: 'M22 12A10 10 0 1 0 2 12 10 10 0 0 0 22 12M2 12H22M12 2Q4 12 12 22Q20 12 12 2',
  Projects: 'M2 6Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18Z',
  Plans: 'M3 3H12L22 13 13 22 3 12ZM7 7H8V8H7Z',
  Settings:
    'M3 6H8M13 6H21M3 12H12M17 12H21M3 18H6M11 18H21M13 6A2.5 2.5 0 1 1 8 6 2.5 2.5 0 1 1 13 6M17 12A2.5 2.5 0 1 1 12 12 2.5 2.5 0 1 1 17 12M11 18A2.5 2.5 0 1 1 6 18 2.5 2.5 0 1 1 11 18',
  bell: 'M5 10A7 7 0 0 1 19 10V14L21 18H3L5 14ZM10 21Q12 23 14 21',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12 3 3 0 0 1 15 12',
  hide: 'M3 3L21 21M3 12Q12 -3 21 12Q12 27 3 12Z',
  down: 'M6 9 12 15 18 9',
  next: 'M9 5 16 12 9 19',
  close: 'M6 6 18 18M6 18 18 6',
  plus: 'M12 4V20M4 12H20',
  search: 'M18 10A8 8 0 1 1 2 10 8 8 0 1 1 18 10M16 16 22 22',
  arrow: 'M5 19 19 5M5 5H19V19',
  clock: 'M22 12A10 10 0 1 0 2 12 10 10 0 1 0 22 12M12 6V12H16',
  message: 'M3 5Q3 3 5 3H19Q21 3 21 5V15Q21 17 19 17H9L3 21Z',
  refresh: 'M21 4V10H15M20 9A9 9 0 1 0 20 16',
  bank: 'M2 9 12 3 22 9ZM3 21H21M6 12V18M12 12V18M18 12V18',
  cloud: 'M7 19A5 5 0 0 1 6 9 6 6 0 0 1 18 10 4.5 4.5 0 0 1 17 19Z',
  check: 'M4 12 10 18 21 6',
  out: 'M10 3H3V21H10M9 12H22M17 7L22 12 17 17',
}
const icon = (k, cl = '') =>
  '<svg class="' +
  cl +
  '" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  (icons[k] || icons.Services) +
  '"/></svg>'
const btn = (key, html, cl = 'soft', aria = '') =>
  '<button type="button" data-act="' +
  esc(key) +
  '" class="' +
  cl +
  '" ' +
  (aria ? 'aria-label="' + esc(aria) + '"' : '') +
  '>' +
  html +
  '</button>'
const tile = (k, cl = '') => '<span class="tile ' + cl + '">' + icon(k) + '</span>'
const color = (s) =>
  ['Paid', 'Active', 'Resolved', 'Settled', 'Purchased', 'Enabled'].includes(s)
    ? 'green'
    : ['Expired', 'Suspended', 'Overdue', 'Rejected', 'Paused', 'Cancelled', 'Failed'].includes(s)
      ? 'red'
      : ['Open', 'In progress', 'Processing', 'New'].includes(s)
        ? 'blue'
        : 'gold'
const pill = (s, t = color(s)) => (s ? '<span class="pill ' + t + '">' + esc(s) + '</span>' : '')
const row = (key, ic, title, sub = '', right = '', tone = '', arrow = false) =>
  btn(
    key,
    tile(ic, tone) +
      '<span class="grow"><b>' +
      esc(title) +
      '</b>' +
      (sub ? '<small>' + esc(sub) + '</small>' : '') +
      '</span>' +
      (right ? '<span class="right">' + right + '</span>' : '') +
      (arrow ? icon('next', 'chev') : ''),
    'item',
  )
const card = (s, msg = 'No records yet') =>
  '<div class="card">' +
  (s || '<div class="empty">' + icon('Projects') + esc(msg) + '</div>') +
  '</div>'
const label = (name, dest = '', cta = 'See all') =>
  '<div class="labelRow"><h2>' +
  esc(name) +
  '</h2>' +
  (dest ? btn(dest, esc(cta), 'link') : '') +
  '</div>'
const info = (...pairs) =>
  '<div class="box">' +
  pairs
    .filter((r) => r && r[1] !== '' && r[1] != null)
    .map(
      ([k, v]) =>
        '<div class="between"><small>' + esc(k) + '</small><span>' + esc(v) + '</span></div>',
    )
    .join('') +
  '</div>'
const notice = (s) => '<div class="banner">' + esc(s) + '</div>'
const format = (s, long = false) =>
  s
    ? new Date(s + 'T12:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        ...(long ? { year: 'numeric' } : {}),
        timeZone: 'Africa/Lagos',
      })
    : 'One time'
const hosted =
  ['http:', 'https:'].includes(location.protocol) &&
  location.hostname !== 'app.servicehubplus.invalid'
let server = hosted ? location.origin : '',
  token = '',
  memberList = [],
  bid = '',
  data,
  tab = 'Home',
  hidden = false,
  filter = 'All',
  modal = '',
  toastTimer,
  owner = true,
  mailOn = false,
  canMail = false,
  busy = false,
  routeEnabled = false
let db, saved
let livePayments = false
try {
  saved = JSON.parse(localStorage.getItem('shp.demo2'))
  if (!hosted) server = localStorage.getItem('shp.host') || ''
} catch {}
try {
  db = sandbox(saved?.db)
} catch {
  db = sandbox()
}
const offline = () => !token
const choices = () => (offline() ? db.businesses : memberList)
function persist() {
  try {
    localStorage.setItem('shp.demo2', JSON.stringify({ db: db.snapshot(), bid }))
  } catch {
    toast('Storage unavailable. Changes only last this session.')
  }
}
function toast(s) {
  clearTimeout(toastTimer)
  $('toast').textContent = s
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4200)
}
function panel(title, body) {
  modal = title
  $('sheet').innerHTML =
    '<div class="titlebar"><h2 id="title">' +
    esc(title) +
    '</h2>' +
    btn('close', icon('close'), 'round', 'Close') +
    '</div>' +
    body
  $('shade').hidden = false
  document.body.classList.add('open')
  $('shell').inert = true
  $('sheet').scrollTop = 0
}
function closeSheet() {
  phoneAdminRetry = null
  signupDraft = adminData = decision = null
  modal = ''
  $('shade').hidden = true
  $('sheet').innerHTML = ''
  document.body.classList.remove('open')
  $('shell').inert = false
}
function go(v) {
  tab = v
  filter = 'All'
  closeSheet()
  render()
  window.scrollTo(0, 0)
}
function apply(d) {
  if (offline()) livePayments = false
  if ('paymentMode' in d) {
    livePayments = d.paymentMode === 'live'
    routeEnabled = d.checkoutEnabled === true
  }
  if ('subscription' in d) subscription = d.subscription
  data = d.state
  owner = data.role === 'owner'
  if ('subscribed' in d) {
    mailOn = d.subscribed
    canMail = d.emailAvailable
  }
}
const pilot = location.protocol !== 'file:'
function welcome() {
  phoneAdminRetry = null
  profile = subscription = null
  token = ''
  data = null
  memberList = []
  bid = ''
  tab = 'Home'
  routeEnabled = false
  livePayments = false
  mailOn = canMail = false
  closeSheet()
  document.body.classList.add('welcome')
  $('top').innerHTML = '<div><b>ServiceHub+</b><small>SynthaxLab</small></div>'
  $('nav').innerHTML = ''
  const secure =
    location.protocol === 'https:' ||
    ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  $('page').innerHTML =
    '<div class="hero"><span>ServiceHub+ · v0.5.1</span><strong>Your workspace</strong><div>Track projects, renewals and invoices in one place.</div></div>' +
    (!secure
      ? notice('Open the secure HTTPS address for this service.')
      : !server
        ? label('Get connected') +
          notice(
            'Enter the HTTPS address your business provided. It will be remembered on this device.',
          ) +
          btn('connection', 'Connect to server', 'primary')
        : label('Welcome back') +
          fields(
            'login',
            '',
            field('email', 'Email', '', 'email') + field('password', 'Password', '', 'password'),
            'Sign in',
          ) +
          '<div class="pair">' +
          btn('form:recover', 'Forgot password?', 'link') +
          btn('form:lookup', 'Find my project', 'link') +
          '</div>' +
          btn('form:accept', 'I have an invitation') +
          btn('form:register', 'Create owner account') +
          '<small class="serverName">' +
          esc(server) +
          '</small>' +
          (!hosted ? btn('connection', 'Change server', 'link') : '')) +
    (nativePhone
      ? btn('phone:test', 'Test Android notification', 'soft') +
        btn('phone:later', 'Test in background · 1 min', 'link')
      : '') +
    notice(
      'Check the payment mode shown after sign-in. Only use Paystack checkout from an invoice you recognise.',
    )
}
function demoStart() {
  if (pilot) return welcome()
  token = ''
  memberList = []
  bid = choices().some((w) => w.id === saved?.bid) ? saved.bid : choices()[0].id
  apply(db.call(bid))
  persist()
  go('Home')
}
async function request(path, p = {}) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 110000)
  const waking = setTimeout(() => {
    $('wait').innerHTML =
      '<span role="status">Waiting for the server…<br>After a quiet period this can take about a minute.</span>'
  }, 4500)
  try {
    const res = await fetch(server + path, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify({ ...p, paymentUI: 501 }),
      signal: controller.signal,
    })
    const x = await res.json()
    if (!res.ok) {
      if (path === '/signup-code' && [401, 404].includes(res.status))
        throw new Problem(
          'This server needs ServiceHub+ v0.3 before email signup is available.',
          400,
        )
      if (res.status === 401 && token) demoStart()
      if ((res.status === 403 || res.status === 404) && path === '/state' && p.bid === bid && token)
        demoStart()
      throw new Problem(x.error || 'Request failed', res.status)
    }
    return x
  } catch (e) {
    if (e instanceof Problem) throw e
    throw new Error(
      'Could not reach your server. Check the connection and refresh before retrying.',
    )
  } finally {
    clearTimeout(timer)
    clearTimeout(waking)
    $('wait').textContent = ''
  }
}
async function loadBusiness(k, reset = true) {
  const w = memberList.find((w) => w.id === k)
  if (!offline() && w?.status && w.status !== 'Active') {
    bid = k
    owner = w.role === 'owner'
    data = subscription = null
    return go('Home')
  }
  const d = offline() ? db.call(k) : await request('/state', { bid: k })
  bid = k
  apply(d)
  if (offline()) persist()
  if (reset) go('Home')
  else {
    closeSheet()
    render()
  }
}
async function session(d) {
  if (d.token) token = d.token
  setProfile(d)
  routeEnabled = d.gateway
  const k =
    d.active ||
    memberList.find((w) => w.role === 'owner' && w.status === 'Active')?.id ||
    memberList.find((w) => w.status === 'Active')?.id ||
    memberList[0]?.id
  try {
    await loadBusiness(k)
    if (nativePhone)
      await phoneLogin().catch((e) => {
        if (e.status === 428) unlockPrompt()
        else toast(e.message)
      })
  } catch (e) {
    demoStart()
    throw e
  }
}
async function change(op, p = {}, dest = tab) {
  const d = offline()
    ? db.call(bid, op, p)
    : await request('/action', {
        bid,
        revision: data.revision,
        op,
        p,
        confirmLive: livePayments && op === 'checkout',
      })
  apply(d)
  if (offline()) persist()
  go(dest)
  if (d.code)
    return panel(
      'Client invitation',
      notice(
        'Send this code privately to the matching email. It expires in 24 hours and works once.',
      ) +
        '<label>Invitation code<textarea readonly>' +
        esc(d.code) +
        '</textarea></label>' +
        btn('copy', 'Copy code', 'primary'),
    )
  if (d.url) {
    const url = new URL(d.url)
    check(url.origin === 'https://checkout.paystack.com', 'Invalid checkout')
    return panel(
      livePayments ? 'Pay with Paystack' : 'Paystack test checkout',
      (livePayments
        ? info(
            ['Business', data.name],
            ['Invoice', byId(data.invoices, p.id).code],
            ['Amount', money(byId(data.invoices, p.id).amount)],
          ) +
          notice(
            'This is a real charge. Complete payment once, then return to Payments to check the result. If already debited, check the status before retrying.',
          )
        : notice('Use test details only. Come back to Payments to verify the result.')) +
        '<a class="primary" href="' +
        esc(url.href) +
        '" rel="noreferrer noopener"' +
        (hosted ? ' target="_blank"' : '') +
        '>' +
        (livePayments ? 'Continue to Paystack' : 'Open test checkout') +
        '</a>' +
        btn('nav:Payments', 'Go to payments'),
    )
  }
  if (op === 'settings' && memberList.length) {
    const w = memberList.find((w) => w.id === bid)
    if (w) w.name = data.name
  }
  if (op === 'renew' || op === 'invoice')
    return detail(
      'Invoices',
      (op === 'renew'
        ? data.invoices.find((i) => i.serviceId === p.id && unpaid(i))
        : data.invoices.find((i) => !i.serviceId && !i.domainId)
      ).id,
    )
  toast(
    {
      settle: 'Settlement request recorded. No funds moved.',
      checkout: 'Demo receipt recorded. No funds moved.',
      transfer: 'Reference sent for owner review.',
      read: 'All caught up',
      confirm: 'Bank receipt recorded.',
      reject: 'Transfer rejected.',
    }[op] || 'Saved',
  )
}
const clientName = (id) => data.clients.find((c) => c.id === id)?.name || ''
const projectName = (id) => data.projects.find((p) => p.id === id)?.name || ''
const amount = (v) => (hidden ? '••••••' : money(v))
const sections = {
  Clients: ['clients', 'client', 'Add client', 'Clients', ''],
  Projects: ['projects', 'project', 'New project', 'Projects', 'blue'],
  Plans: ['plans', 'plan', 'New plan', 'Plans', 'gold'],
  Services: ['services', 'assign', 'Assign service', 'Services', 'green'],
  Invoices: ['invoices', 'invoice', 'New invoice', 'Invoices', 'blue'],
  Domains: ['domains', 'domain', 'Request domain', 'Domains', ''],
  Support: ['tickets', 'ticket', 'New ticket', 'message', 'blue'],
  Payments: ['payments', '', '', 'Payments', 'green'],
  Notifications: ['events', '', '', 'bell', ''],
  Requests: ['requests', '', '', 'Wallet', ''],
}
function item(section, r) {
  const dest = 'detail:' + section + ':' + r.id,
    cn = clientName(r.clientId)
  switch (section) {
    case 'Clients':
      return row(
        dest,
        'Clients',
        r.name,
        r.email,
        pill(r.enabled ? (r.linked ? 'Active' : 'Enabled') : 'Paused'),
        '',
        true,
      )
    case 'Projects':
      return row(dest, 'Projects', r.name, cn, r.url ? icon('next', 'chev') : '', 'blue', !r.url)
    case 'Plans':
      return row(
        dest,
        'Plans',
        r.name,
        r.type + ' · ' + r.cycle,
        amount(r.amount) + (!r.enabled ? pill('Paused') : ''),
        'gold',
      )
    case 'Invoices':
      return row(
        dest,
        'Invoices',
        owner ? cn : r.label,
        r.code + ' · ' + format(r.due),
        amount(r.amount) + pill(r.status),
        r.status === 'Overdue' ? 'red' : 'blue',
      )
    case 'Services':
      return row(
        dest,
        r.type === 'Domain' ? 'Domains' : r.type === 'Hosting' ? 'cloud' : 'Services',
        r.name,
        owner ? cn : projectName(r.projectId),
        amount(r.amount) +
          pill(r.due && r.status !== 'Expired' ? format(r.due) : r.status, color(r.status)),
        '',
      )
    case 'Domains':
      return row(dest, 'Domains', r.name, cn, pill(r.status), '')
    case 'Support':
      return row(dest, 'message', r.title, cn + ' · ' + r.priority, pill(r.status), 'blue')
    case 'Payments':
      return row(
        dest,
        r.route === 'Bank' ? 'bank' : 'Payments',
        r.code + ' · ' + cn,
        (livePayments ? 'Paystack' : r.route) + ' · ' + format(r.paidAt || r.at),
        amount(r.amount) + pill(r.status),
        'green',
      )
    case 'Requests':
      return row(
        dest,
        'arrow',
        'Settlement request',
        format(r.at, true),
        amount(r.amount) + pill(r.status),
        '',
      )
    case 'Notifications':
      return row(dest, 'bell', r.title, format(r.at, true), r.read ? '' : pill('New'), 'blue', true)
  }
}
function hero(title, total, k1, v1, k2, v2) {
  const waves = Array.from(
    { length: 30 },
    (_, i) =>
      '<path d="M' +
      (200 + i * 5) +
      ' -40 C' +
      (218 + i * 6) +
      ' 140 ' +
      (375 + i) +
      ' 65 ' +
      (124 + i * 4) +
      ' 218"/>',
  ).join('')
  return (
    '<section class="hero"><svg viewBox="0 0 360 180" preserveAspectRatio="none" class="wave"><circle cx="355" cy="-15" r="108" fill="#ffffff11" stroke="none"/>' +
    waves +
    '</svg><div class="between"><span>' +
    esc(title) +
    '</span>' +
    btn('eye', icon(hidden ? 'hide' : 'eye'), 'round', 'Toggle amounts') +
    '</div><strong>' +
    amount(total) +
    '</strong><div class="summary"><div><span>' +
    k1 +
    '</span><b>' +
    v1 +
    '</b></div><div><span>' +
    k2 +
    '</span><b>' +
    v2 +
    '</b></div></div></section>'
  )
}
function homePage() {
  const sv = data.services,
    open = data.invoices.filter(unpaid),
    due = sum(open, (i) => i.amount)
  const active = sv.filter((s) => ['Active', 'Expiring'].includes(s.status)),
    renew = sv
      .filter((s) => s.due && !['Cancelled', 'Suspended'].includes(s.status))
      .sort((a, b) => a.due.localeCompare(b.due))
  const mrr = Math.round(
    sum(
      active,
      (s) =>
        s.amount *
        {
          Monthly: 1,
          Quarterly: 1 / 3,
          Yearly: 1 / 12,
          Custom: 365.25 / (12 * s.days),
          'One time': 0,
        }[s.cycle],
    ),
  )
  const quick = owner
    ? [
        ['form:client', 'add', 'Add client', ''],
        ['form:invoice', 'Invoices', 'Invoice', 'blue'],
        ['form:assign', 'Services', 'Service', 'green'],
        ['nav:Support', 'Support', 'Support', 'gold'],
      ]
    : [
        ['nav:Invoices', 'Invoices', 'Invoices', ''],
        ['form:domain', 'Domains', 'Domain', 'blue'],
        ['nav:Payments', 'Payments', 'Payments', 'green'],
        ['form:ticket', 'Support', 'New ticket', 'gold'],
      ]
  const actions =
    '<div class="shortcuts">' +
    quick.map(([key, k, name, col]) => btn(key, tile(k, col) + name, '')).join('') +
    '</div>'
  let main = owner
    ? hero(
        'Monthly recurring revenue',
        mrr,
        'Active services',
        String(active.length).padStart(2, '0'),
        'Outstanding',
        amount(due),
      )
    : hero(
        'Total outstanding',
        due,
        'Services',
        sv.length,
        'Next renewal',
        format(renew.find((s) => s.due >= today())?.due || '') === 'One time'
          ? '—'
          : format(renew.find((s) => s.due >= today()).due),
      )
  const needs = [
    ...data.payments
      .filter((p) => owner && p.route === 'Bank' && p.status === 'Pending')
      .map((p) =>
        row(
          'detail:Payments:' + p.id,
          'bank',
          'Review bank transfer',
          p.code + ' · ' + amount(p.amount),
          pill('Pending'),
          'gold',
          true,
        ),
      ),
    ...open
      .filter((i) => owner && i.status === 'Overdue')
      .map((i) =>
        row(
          'detail:Invoices:' + i.id,
          'clock',
          clientName(i.clientId),
          i.code + ' · ' + amount(i.amount),
          pill('Overdue'),
          'red',
          true,
        ),
      ),
    ...data.tickets
      .filter((t) => !['Closed', 'Resolved'].includes(t.status))
      .map((t) =>
        row(
          'detail:Support:' + t.id,
          'message',
          t.title,
          clientName(t.clientId) + ' · Support',
          pill(t.status),
          'blue',
          true,
        ),
      ),
    ...data.domains
      .filter((d) => ['Pending', 'Checking', 'Payment pending'].includes(d.status))
      .map((d) =>
        row(
          'detail:Domains:' + d.id,
          'Domains',
          d.name,
          'Domain request',
          pill(d.status),
          '',
          true,
        ),
      ),
  ]
  const attention =
    label('Needs attention') + card(needs.slice(0, 4).join(''), 'You’re all caught up')
  const renewals =
    label('Upcoming renewals', 'nav:Services') +
    card(
      renew
        .filter((s) => s.due >= today())
        .slice(0, 4)
        .map((s) => item('Services', s))
        .join(''),
      'No upcoming renewals',
    )
  const bills =
    label('Invoices due', 'nav:Invoices') +
    card(
      open
        .slice(0, 4)
        .map((i) => item('Invoices', i))
        .join(''),
      'No open invoices',
    )
  return (
    '<div class="grid"><div>' +
    main +
    actions +
    (owner && !data.clients.length
      ? notice(
          'Start with a client, then add a project and a plan under More. Assign a service to begin tracking renewals.',
        )
      : '') +
    '</div><div>' +
    (owner ? attention + renewals : bills + attention) +
    '</div></div>'
  )
}
function walletPage() {
  const w = data.wallet
  if (livePayments)
    return (
      '<div class="titlebar"><h1>Payment ledger</h1></div>' +
      hero(
        'Net receipts',
        w.net,
        'Gross',
        amount(w.gross),
        'Total fees',
        amount(w.fees + w.commission),
      ) +
      info(
        ['Paystack fees', amount(w.fees)],
        ['SynthaxLab commission', amount(w.commission)],
        ['New checkouts', subscription?.plan === 'Premium' ? 'Premium · 0%' : 'Free · 1%'],
      ) +
      notice(
        routeEnabled
          ? 'Paystack handles settlement directly. Check your bank or Paystack for payout status. Receipts exclude later refunds and disputes.'
          : 'New payments are paused or your Paystack subaccount needs setup. Contact SynthaxLab.',
      ) +
      label('Recent payments', 'nav:Payments', 'All payments') +
      card(
        data.payments
          .slice(0, 8)
          .map((p) => item('Payments', p))
          .join(''),
        'No payments yet',
      )
    )
  return (
    '<div class="titlebar"><h1>Private wallet</h1>' +
    btn('nav:Requests', 'Requests', 'link') +
    '</div><div class="grid"><div>' +
    hero(
      'Available to request',
      w.available,
      'Requested',
      amount(w.reserved),
      'Settled',
      amount(w.paid),
    ) +
    btn('form:settle', icon('arrow') + ' Request settlement', 'primary') +
    card(
      row(
        'form:settings',
        'Wallet',
        'Receive payments',
        data.route === 'Bank' ? 'Business bank account' : 'Wallet checkout',
        '',
        '',
        true,
      ),
    ) +
    notice(
      'This ledger tracks test earnings only. Direct transfers are excluded. Requests reserve earnings without moving money.',
    ) +
    '</div><div>' +
    label('Earnings') +
    info(
      ['Wallet receipts', amount(w.gross)],
      ['Gateway fees', amount(w.fees)],
      ['Net earnings', amount(w.net)],
    ) +
    label('Wallet activity', 'nav:Payments', 'All payments') +
    card(
      data.payments
        .filter((p) => p.route === 'Wallet')
        .slice(0, 5)
        .map((p) => item('Payments', p))
        .join(''),
      'No wallet payments',
    ) +
    '</div></div>'
  )
}
function more() {
  const options = owner
    ? [
        'Projects',
        'Plans',
        'Services',
        'Payments',
        'Domains',
        'Support',
        ...(livePayments ? [] : ['Requests']),
      ]
    : ['Projects', 'Domains', 'Payments']
  return (
    '<div class="grid"><div><h1>More</h1>' +
    label('Business tools') +
    card(
      options
        .map((n) =>
          row(
            'nav:' + n,
            sections[n][3],
            n === 'Requests' ? 'Settlement requests' : n,
            data[sections[n][0]].length + ' records',
            '',
            sections[n][4],
            true,
          ),
        )
        .join(''),
    ) +
    '</div><div>' +
    label('Workspace') +
    card(
      row('switch', 'Clients', 'Switch workspace', data.name, '', '', true) +
        (owner
          ? row(
              'form:settings',
              'Settings',
              'Business settings',
              'Billing route, bank details and tax',
              '',
              'blue',
              true,
            )
          : '') +
        row(
          'nav:Notifications',
          'bell',
          'Notifications',
          'Activity and renewal alerts',
          '',
          'gold',
          true,
        ) +
        row('refresh', 'refresh', 'Refresh', 'Check for updates', '', 'green', true),
    ) +
    (nativePhone && !offline()
      ? label('On this phone') +
        card(row('phone:open', 'bell', 'Android notifications', phoneSummary(), '', 'blue', true))
      : '') +
    platformLinks() +
    label('Account') +
    card(
      offline()
        ? row(
            'connection',
            'cloud',
            'Connect to server',
            'Sign in, register or accept an invitation',
            '',
            'blue',
            true,
          )
        : row('logout', 'out', 'Sign out', 'Return to sign-in', '', 'red', true),
    ) +
    notice(
      offline()
        ? 'Local demo · Use fictional data only. Profiles on this device can switch between roles. No payments or messages leave the demo.'
        : 'Connected to ' +
            server +
            (livePayments ? ' · Live payments through Paystack.' : ' · Payments are in test mode.'),
    ) +
    '</div></div>'
  )
}
function rowsFor(list) {
  return list.filter((r) => filter === 'All' || r.status === filter)
}
function listPage() {
  const [key, op, title] = sections[tab]
  const list = data[key],
    states = [...new Set(list.map((r) => r.status).filter(Boolean))]
  const add = op && (owner || ['ticket', 'domain'].includes(op))
  if (!states.includes(filter)) filter = 'All'
  return (
    '<div class="listPage"><div class="titlebar"><h1>' +
    (tab === 'Requests' ? 'Settlement requests' : tab) +
    '</h1>' +
    (add
      ? btn('form:' + op, icon('plus') + title, 'primary mini')
      : tab === 'Notifications'
        ? btn('run:read', 'Mark all read', 'link')
        : '') +
    '</div>' +
    (tab === 'Notifications' && nativePhone && !offline()
      ? btn('phone:open', 'Android notifications', 'primary')
      : '') +
    (tab === 'Notifications' && !offline() && canMail
      ? btn('emails', 'Email alerts · ' + (mailOn ? 'On' : 'Off'))
      : '') +
    (list.length
      ? '<div class="search">' +
        icon('search') +
        '<input id="search" type="search" placeholder="Search ' +
        tab.toLowerCase() +
        '" aria-label="Search ' +
        tab.toLowerCase() +
        '"></div>'
      : '') +
    (states.length
      ? '<div class="filters">' +
        ['All', ...states]
          .map((s) => btn('filter:' + s, s, s === filter ? 'selected' : ''))
          .join('') +
        '</div>'
      : '') +
    '<div id="rows">' +
    listRows('') +
    '</div></div>'
  )
}
function listRows(q) {
  return card(
    rowsFor(data[sections[tab][0]])
      .filter((r) =>
        [
          r.name,
          r.email,
          r.title,
          r.label,
          r.code,
          r.ref,
          r.type,
          clientName(r.clientId),
          projectName(r.projectId),
        ]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()),
      )
      .map((r) => item(tab, r))
      .join(''),
    q ? 'No matching records' : 'No ' + tab.toLowerCase() + ' yet',
  )
}
function render() {
  if (!offline() && !data) return restrictedPage()
  document.body.classList.remove('welcome')
  const links = owner
    ? ['Home', 'Clients', 'Invoices', 'Wallet', 'More']
    : ['Home', 'Services', 'Invoices', 'Support', 'More']
  $('top').innerHTML =
    '<div class="grow"><span class="sub">ServiceHub+　/　' +
    (offline() ? 'Demo' : livePayments ? 'Live' : 'Test') +
    ' · ' +
    (owner ? 'Owner' : 'Client') +
    '</span>' +
    btn('switch', '<span>' + esc(data.name) + '</span>' + icon('down'), 'who', 'Switch workspace') +
    '</div>' +
    btn(
      'nav:Notifications',
      icon('bell'),
      'round' + (data.events.some((e) => !e.read) ? ' dot' : ''),
      'Notifications',
    )
  $('nav').innerHTML = links
    .map((n) =>
      btn('nav:' + n, icon(n) + n, (links.includes(tab) ? tab : 'More') === n ? 'active' : ''),
    )
    .join('')
  $('page').innerHTML =
    (livePayments && ['Invoices', 'Payments'].includes(tab)
      ? notice(
          routeEnabled
            ? 'Live payments · Paystack charges real money.'
            : 'Live checkout unavailable. Do not send money outside the app.',
        )
      : '') +
    (tab === 'Home'
      ? homePage()
      : tab === 'More'
        ? more()
        : tab === 'Wallet'
          ? walletPage()
          : listPage()) +
    btn(
      offline() ? 'connection' : 'refresh',
      offline()
        ? location.protocol === 'file:'
          ? 'Offline demo　·　About this preview'
          : 'Offline demo　·　Connect to server'
        : 'Online　·　Refresh',
      'mark',
    )
}
function field(k, title, v = '', type = 'text', required = true, hint = '', lock = false) {
  const attrs =
    ' name="' +
    k +
    '" placeholder="' +
    esc(hint) +
    '" ' +
    (required ? 'required ' : '') +
    (lock ? 'readonly ' : '')
  return (
    '<label>' +
    esc(title) +
    (type === 'note'
      ? '<textarea ' + attrs + '>' + esc(v) + '</textarea>'
      : '<input type="' +
        type +
        '" ' +
        attrs +
        ' value="' +
        esc(v) +
        '" ' +
        (type === 'number' ? 'step="0.01" min="0" inputmode="decimal"' : '') +
        '>') +
    '</label>'
  )
}
function dropdown(k, title, items, v) {
  return (
    '<label>' +
    esc(title) +
    '<select name="' +
    k +
    '">' +
    items
      .map((it) => {
        const [key, name] = Array.isArray(it) ? it : [it, it]
        return (
          '<option value="' +
          esc(key) +
          '" ' +
          (v === key ? 'selected' : '') +
          '>' +
          esc(name) +
          '</option>'
        )
      })
      .join('') +
    '</select></label>'
  )
}
const tick = (k, name, v = false) =>
  '<label><input name="' +
  k +
  '" type="checkbox" ' +
  (v ? 'checked' : '') +
  '>' +
  esc(name) +
  '</label>'
const fields = (op, key, inner, submit = 'Save') =>
  '<form data-form="' +
  op +
  '" data-id="' +
  esc(key) +
  '">' +
  inner +
  '<button type="submit" class="primary">' +
  esc(submit) +
  '</button></form>'
const banking = (a) =>
  a ? info(['Bank', a.bank], ['Account name', a.holder], ['Account number', a.number]) : ''
function edit(op, key = '') {
  const section = Object.keys(sections).find((k) => sections[k][1] === op)
  const list = op === 'service' ? 'services' : sections[section]?.[0]
  const r = key && list ? byId(data[list], key) : {}
  const clients = (data?.clients ?? []).filter((c) => c.enabled)
  const choose = owner
    ? dropdown(
        'clientId',
        'Client',
        clients.map((c) => [c.id, c.name]),
      )
    : ''
  const opt = (k, t, v = r[k], type = 'text') => field(k, t, v, type, false)
  const internal = opt('internal', 'Owner notes', r.internal, 'note')
  const charge = field('amount', 'Amount (₦)', r.amount ? r.amount / 100 : '', 'number')
  const cycle =
    dropdown('cycle', 'Billing cycle', cycles, r.cycle) +
    opt('days', 'Days for custom cycle', r.days || '', 'number')
  const auto = tick('auto', 'Automatically issue renewal invoices', r.auto)
  const show = (t, h, b) => panel(t, fields(op, key, h, b))
  const need = (desc, k, title) =>
    panel('One more step', notice(desc) + btn('form:' + k, title, 'primary'))
  if (owner && !clients.length && ['invoice', 'project', 'domain', 'ticket'].includes(op))
    return need('Add or enable a client first.', 'client', 'Add client')
  switch (op) {
    case 'client':
      return show(
        key ? 'Edit client' : 'Add client',
        field('name', 'Client name', r.name) +
          field('email', 'Login email', r.email, 'email', true, '', !!key) +
          opt('contact', 'Contact person') +
          opt('phone', 'Phone', r.phone, 'tel') +
          internal,
      )
    case 'plan':
      return show(
        key ? 'Edit plan' : 'New plan',
        field('name', 'Plan name', r.name) +
          dropdown('type', 'Service type', types, r.type) +
          charge +
          cycle +
          opt('limits', 'Plan limits') +
          opt('description', 'Description'),
      )
    case 'project':
      return show(
        'New project',
        choose +
          field('name', 'Project name') +
          opt('url', 'Project URL', '', 'url') +
          opt('description', 'Description'),
      )
    case 'assign': {
      const plans = data.plans.filter((p) => p.enabled)
      if (!data.projects.length)
        return need('A service belongs to a client project.', 'project', 'New project')
      if (!plans.length) return need('Create or enable a pricing plan.', 'plan', 'New plan')
      return show(
        'Assign service',
        dropdown(
          'projectId',
          'Project',
          data.projects.map((p) => [p.id, clientName(p.clientId) + ' · ' + p.name]),
        ) +
          dropdown(
            'planId',
            'Plan',
            plans.map((p) => [p.id, p.name + ' · ' + money(p.amount) + ' · ' + p.cycle]),
          ) +
          field('start', 'Start date', today(), 'date') +
          notice('Leave overrides blank to use the plan’s price, name and billing schedule.') +
          opt('name', 'Service name override') +
          opt('amount', 'Amount override (₦)', '', 'number') +
          opt('due', 'Next billing date', '', 'date') +
          auto +
          opt('provider', 'Provider (private)') +
          internal,
        'Assign service',
      )
    }
    case 'service':
      return show(
        'Edit service',
        field('name', 'Name', r.name) +
          charge +
          cycle +
          opt('due', 'Renewal date', r.due, 'date') +
          dropdown('status', 'Status', phases, r.status) +
          auto +
          opt('usage', 'Usage') +
          opt('provider', 'Provider (private)') +
          internal,
      )
    case 'invoice':
      return show(
        'New invoice',
        choose +
          field('label', 'Description') +
          charge +
          field('due', 'Payment due', offset(today(), 7), 'date') +
          notice(
            data.route +
              ' · ' +
              data.tax / 100 +
              '% tax added. Change defaults in Business settings.',
          ),
        'Issue invoice',
      )
    case 'domain':
      return show(
        'Request domain',
        choose +
          field('name', 'Domain name', '', 'text', true, 'example.com.ng') +
          notice('The business reviews availability and handles registration manually.'),
        'Send request',
      )
    case 'ticket':
      return show(
        'New support ticket',
        choose +
          dropdown('serviceId', 'Related service', [
            ['', 'General enquiry'],
            ...data.services.map((s) => [
              s.id,
              (owner ? clientName(s.clientId) + ' · ' : '') + s.name,
            ]),
          ]) +
          field('title', 'Subject') +
          dropdown('priority', 'Priority', ['Low', 'Normal', 'High'], 'Normal') +
          field('text', 'Message', '', 'note'),
        'Open ticket',
      )
    case 'settings':
      return show(
        'Business settings',
        field('name', 'Business name', data.name) +
          dropdown(
            'route',
            'Payment route for new invoices',
            livePayments ? ['Wallet'] : ['Wallet', 'Bank'],
            data.route,
          ) +
          field('tax', 'Tax (%)', data.tax / 100, 'number') +
          (livePayments
            ? notice(
                'Paystack settles to your verified business subaccount. Contact SynthaxLab for changes.',
              )
            : label('Business account') +
              notice(
                'Use test data only. Bank invoices show these details to the billed client. Existing invoices keep their original details.',
              ) +
              opt('bank', 'Bank', data.account?.bank) +
              opt('holder', 'Account name', data.account?.holder) +
              opt('number', 'Account number · 10 digits', data.account?.number)),
      )
    case 'settle':
      if (!data.account)
        return need(
          'Add a test bank account for settlement requests.',
          'settings',
          'Business settings',
        )
      return show(
        'Request settlement',
        info(['Available', money(data.wallet.available)]) +
          banking(data.account) +
          charge +
          notice('This reserves test earnings for manual review. No payout is sent.'),
        'Submit request',
      )
    case 'new':
      return show(
        'New business',
        field('name', 'Business name') +
          notice(
            offline()
              ? 'This demo workspace stays on your device.'
              : 'Your sign-in will have owner access.',
          ),
        'Create workspace',
      )
    case 'join':
      return show('Join a business', field('invite', 'Invitation code'), 'Join workspace')
    case 'connection':
      return show(
        'Connect to server',
        notice('Use your trusted ServiceHub+ address. Check the domain before signing in.') +
          field(
            'host',
            'Server address',
            server || 'https://servicehub-plus-free.onrender.com',
            'url',
            true,
            'https://your-server.example',
          ),
        'Continue',
      )
    case 'register':
    case 'accept':
    case 'login':
    case 'lookup':
    case 'recover':
    case 'reset': {
      const t = {
        register: 'Create owner account',
        accept: 'Accept invitation',
        login: 'Sign in',
        recover: 'Send recovery code',
        lookup: 'Find my project',
        reset: 'Reset password',
      }[op]
      const pw = field(
        'password',
        op === 'login' ? 'Password' : 'Password · 10–128 characters',
        '',
        'password',
      )
      let h =
        notice(server) +
        (op === 'register'
          ? field('name', 'Business name') +
            notice(
              'Start free with up to 10 active clients. Verify your email to activate your business.',
            )
          : op === 'accept'
            ? field('invite', 'Invitation code')
            : '')
      if (op !== 'reset') h += field('email', 'Email', '', 'email')
      h +=
        op === 'recover'
          ? ''
          : op === 'lookup'
            ? field('lookup', 'Project name or website domain')
            : op === 'reset'
              ? field('code', 'Recovery code') + pw
              : pw
      panel(
        t,
        fields(op, '', h, ['register', 'accept'].includes(op) ? 'Send verification code' : t) +
          (op === 'login'
            ? btn('form:register', 'Create owner account') +
              btn('form:accept', 'I have an invitation') +
              btn('form:lookup', 'Find my project') +
              btn('form:recover', 'Forgot password?', 'link')
            : op === 'recover'
              ? btn('form:reset', 'I have a recovery code')
              : ''),
      )
    }
  }
}
function detail(section, key) {
  const r = byId(data[sections[section][0]], key)
  const cn = clientName(r.clientId)
  const editBtn = (o, name) => btn('form:' + o + ':' + key, name)
  const run = (o, name, cl) => btn('run:' + o + ':' + key, name, cl)
  const related = (n, fn) => {
    const rows = data[sections[n][0]].filter(fn)
    return rows.length ? label(n) + card(rows.map((x) => item(n, x)).join('')) : ''
  }
  const bills = (fn) => related('Invoices', fn)
  const cash =
    '<div class="between"><span class="amount">' +
    amount(r.amount || 0) +
    '</span>' +
    pill(r.status) +
    '</div>'
  switch (section) {
    case 'Clients':
      return panel(
        r.name,
        info(
          ['Email', r.email],
          ['Contact', r.contact],
          ['Phone', r.phone],
          ['Owner notes', r.internal],
        ) +
          editBtn('client', 'Edit client') +
          (!offline() && !r.linked && r.enabled
            ? run('invite', 'Generate invitation', 'primary')
            : '') +
          run('toggleClient', r.enabled ? 'Pause client access' : 'Restore access') +
          related('Projects', (x) => x.clientId === key) +
          bills((i) => i.clientId === key),
      )
    case 'Projects':
      return panel(
        r.name,
        info(['Client', cn], ['Website', r.url], ['Description', r.description]) +
          related('Services', (x) => x.projectId === key),
      )
    case 'Plans':
      return panel(
        r.name,
        info(
          ['Type', r.type],
          ['Price', amount(r.amount)],
          ['Billing', r.cycle],
          ['Days', r.days || ''],
          ['Limits', r.limits],
          ['Description', r.description],
        ) +
          editBtn('plan', 'Edit plan') +
          run('togglePlan', r.enabled ? 'Pause plan' : 'Enable plan'),
      )
    case 'Services': {
      const open = data.invoices.find((i) => unpaid(i) && i.serviceId === key)
      const renewal = open
        ? btn('detail:Invoices:' + open.id, 'View open invoice', 'primary')
        : ['Cancelled', 'Suspended'].includes(r.status)
          ? ''
          : run('renew', 'Create renewal invoice', 'primary')
      return panel(
        r.name,
        cash +
          info(
            ['Project', projectName(r.projectId)],
            ['Client', cn],
            ['Cycle', r.cycle],
            ['Next billing', format(r.due, true)],
            ['Auto invoice', r.auto ? 'On' : 'Off'],
            ['Usage', r.usage],
            ['Provider', r.provider],
            ['Owner notes', r.internal],
          ) +
          renewal +
          (owner ? editBtn('service', 'Edit service') : '') +
          bills((i) => i.serviceId === key) +
          (r.history
            ? label('History') + info(...r.history.map((x) => [format(x.at, true), x.action]))
            : ''),
      )
    }
    case 'Invoices': {
      const pending = data.payments.find((p) => p.invoiceId === key && p.status === 'Pending')
      let h =
        cash +
        info(
          ['From', data.name],
          ['To', cn],
          ['For', r.label],
          ['Issued', format(r.at, true)],
          ['Due', format(r.due, true)],
          ['Subtotal', amount(r.base)],
          ['Tax', amount(r.tax)],
          ['Payment route', livePayments ? 'Paystack' : r.route],
        ) +
        banking(r.account)
      if (unpaid(r)) {
        if (pending) h += btn('detail:Payments:' + pending.id, 'View pending payment', 'primary')
        if (!livePayments && r.route === 'Bank' && !pending)
          h += fields(
            'transfer',
            key,
            notice('Test reference only. Do not transfer money.') +
              field('reference', 'Transfer reference'),
            'Send for review',
          )
        if (r.route === 'Wallet')
          h += offline()
            ? run('checkout', 'Simulate payment', 'primary')
            : livePayments
              ? owner
                ? notice('Only the billed client can pay this invoice through Paystack.')
                : routeEnabled
                  ? notice('Real payment · Check the business and amount before continuing.') +
                    run('checkout', 'Pay ' + money(r.amount) + ' with Paystack', 'primary')
                  : notice('Checkout is unavailable. Contact the business.')
              : routeEnabled
                ? run('checkout', 'Open test checkout', 'primary')
                : notice('Paystack test checkout is disabled on this server.')
        if (owner && !pending) h += btn('ask:cancel:' + key, 'Cancel invoice')
      }
      h += related('Payments', (p) => p.invoiceId === key)
      return panel(r.code, h)
    }
    case 'Payments': {
      let h =
        cash +
        info(
          ['Invoice', r.code],
          ['Client', cn],
          ['Route', livePayments ? 'Paystack' : r.route],
          ['Reference', r.ref],
          ['Date', format(r.paidAt || r.at, true)],
          [
            livePayments ? 'Paystack fee' : 'Fee',
            r.fee == null || (livePayments && r.status !== 'Paid') ? '' : amount(r.fee),
          ],
          ['Plan at checkout', owner && r.live ? r.checkoutPlan : ''],
          [
            'SynthaxLab commission',
            owner && r.live && ['Paid', 'Pending'].includes(r.status) ? amount(r.commission) : '',
          ],
          [
            'Net receipt',
            owner && r.live && r.status === 'Paid' ? amount(r.amount - r.fee - r.commission) : '',
          ],
        )
      if (r.status === 'Pending')
        h +=
          r.route === 'Bank'
            ? owner
              ? notice(
                  'A reference alone does not confirm a transfer. Check the credit independently before confirming. This build is for testing only.',
                ) +
                btn('ask:confirm:' + key, 'Confirm test credit', 'primary') +
                btn('ask:reject:' + key, 'Reject reference')
              : notice('Awaiting owner review.')
            : btn(
                'verify:' + key,
                livePayments ? 'Check payment status' : 'Verify test checkout',
                'primary',
              )
      return panel('Payment details', h + btn('detail:Invoices:' + r.invoiceId, 'View invoice'))
    }
    case 'Requests':
      return panel(
        'Settlement request',
        cash +
          banking(r.account) +
          info(['Requested', format(r.at, true)], ['Reference', r.reference]),
      )
    case 'Domains':
      return panel(
        r.name,
        info(['Client', cn], ['Status', r.status]) +
          bills((i) => i.domainId === key) +
          (owner
            ? fields(
                'domainStatus',
                key,
                dropdown('status', 'Update status', domainStates, r.status) +
                  field('amount', 'Price for Payment pending (₦)', '', 'number', false) +
                  notice('Selecting Payment pending issues an invoice.'),
              )
            : ''),
      )
    case 'Support':
      return panel(
        r.title,
        info(
          ['Client', cn],
          ['Priority', r.priority],
          ['Status', r.status],
          ['Service', data.services.find((s) => s.id === r.serviceId)?.name],
        ) +
          r.messages
            .map(
              (m) =>
                '<div class="box"><small>' +
                esc(m.by) +
                ' · ' +
                format(m.at, true) +
                (m.internal ? ' · Private' : '') +
                '</small><div class="note">' +
                esc(m.text) +
                '</div></div>',
            )
            .join('') +
          fields(
            'reply',
            key,
            field('text', 'Reply', '', 'note', !owner) +
              (owner
                ? dropdown('status', 'Status', ticketStates, r.status) +
                  tick('internal', 'Owner note only')
                : ''),
            'Send update',
          ),
      )
    case 'Notifications':
      return panel(
        'Notification',
        info(['Date', format(r.at, true)], ['Update', r.title]) +
          (sections[r.section] || (r.section === 'Wallet' && owner)
            ? btn('nav:' + r.section, 'View ' + esc(r.section))
            : r.section === 'Settings' && owner
              ? btn('form:settings', 'Business settings')
              : ''),
      )
  }
}
async function guard(work) {
  if (busy) return
  busy = true
  $('wait').hidden = false
  try {
    await work()
  } catch (e) {
    if (!offline() && e.status === 423) {
      try {
        setProfile(await request('/me'))
        await loadBusiness(bid)
      } catch {
        welcome()
      }
    }
    if (!offline() && e.status === 428) return unlockPrompt()
    if (!offline() && e.status === 409) {
      try {
        await loadBusiness(bid, false)
      } catch {}
    }
    toast(e.message)
  } finally {
    busy = false
    $('wait').hidden = true
    if (phonePending && !offline() && nativePhone) queueMicrotask(() => guard(followAlert))
  }
}
async function submit(f) {
  const op = f.dataset.form,
    p = Object.fromEntries(new FormData(f))
  if (f.dataset.id) p.id = f.dataset.id
  for (const k of ['auto', 'internal'])
    if (f.elements.namedItem(k)?.type === 'checkbox') p[k] = p[k] === 'on'
  switch (op) {
    case 'connection': {
      const url = new URL(p.host)
      check(
        !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
        'Use just the server origin, without a path',
      )
      check(
        url.protocol === 'https:' ||
          (url.origin === location.origin &&
            ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)),
        'Use a secure HTTPS address',
      )
      check(!hosted || url.origin === location.origin, 'Open the app directly at the chosen server')
      check(
        location.protocol !== 'file:',
        'Use the Android app or open this address in your browser to connect.',
      )
      if (nativePhone && url.origin !== server && server) nativePhone.clear()
      server = url.origin
      try {
        localStorage.setItem('shp.host', server)
      } catch {}
      return welcome()
    }
    case 'new':
      if (offline()) return loadBusiness(db.add(txt(p.name, 'Business name', 60)))
    case 'login':
    case 'join':
      return session(await request('/' + op, p))
    case 'accept':
    case 'register':
      check(
        p.password.length >= 10 && p.password.length <= 128,
        'Use 10 to 128 characters for your password.',
      )
      if (op === 'register') txt(p.name, 'Business name', 60)
      await request('/signup-code', { email: p.email })
      signupDraft = p
      return codePanel('signup', p.email)
    case 'signup':
      check(signupDraft, 'Start your signup again.')
      return session(await request('/register', { ...signupDraft, verification: p.code }))
    case 'adminVerify':
      await request('/admin-unlock', p)
      setProfile(await request('/me'))
      render()
      if (phoneAdminRetry) {
        const list = phoneAdminRetry
        phoneAdminRetry = null
        return enablePhone(list)
      }
      return openAdmin()
    case 'accountVerify':
      setProfile(await request('/confirm-email', p))
      closeSheet()
      render()
      return toast('Email verified')
    case 'phonePrefs':
      return enablePhone(new FormData(f).getAll('channel'))
    case 'decision':
      return commitDecision(p.reason)
    case 'lookup':
    case 'recover':
      await request('/recover', p)
      if (op === 'lookup') welcome()
      else edit('reset')
      return toast('If your account matches, check your email.')
    case 'reset':
      await request('/reset', p)
      welcome()
      return toast('Password updated. Sign in again.')
    default:
      return change(
        op,
        p,
        {
          client: 'Clients',
          invoice: 'Invoices',
          assign: 'Services',
          plan: 'Plans',
          project: 'Projects',
          ticket: 'Support',
          domain: 'Domains',
          settle: 'Requests',
          settings: 'More',
        }[op] || tab,
      )
  }
}
async function clickAction(action) {
  const [op, k, key] = action.split(':')
  if (pilot && !token && op === 'nav') return welcome()
  switch (op) {
    case 'phone':
      return phoneAction(k)
    case 'resend':
      return sendProof(k)
    case 'subscription':
      apply(await request('/state', { bid }))
      render()
      return subscriptionPage()
    case 'billing':
      return changeSubscription(k)
    case 'admin':
      return openAdmin()
    case 'group':
      adminGroup = k
      return dashboard()
    case 'business':
      return businessDetails(k)
    case 'decide':
      return decisionForm(k, key)
    case 'nav':
      return go(k)
    case 'close':
      return closeSheet()
    case 'eye':
      hidden = !hidden
      return render()
    case 'filter':
      filter = k
      return render()
    case 'form':
      return edit(k, key)
    case 'detail':
      return detail(k, key)
    case 'run':
      return change(k, key ? { id: key } : {})
    case 'ask':
      return panel(
        {
          cancel: 'Cancel this invoice?',
          confirm: 'Record this test credit?',
          reject: 'Reject this reference?',
        }[k],
        notice('This action updates the billing record and cannot be undone.') +
          btn('run:' + k + ':' + key, 'Yes, continue', 'primary') +
          btn('close', 'Go back'),
      )
    case 'switch':
      return panel(
        'Switch workspace',
        (offline()
          ? notice('Demo profiles share one device. Select a client to see their portal.')
          : '') +
          card(
            choices()
              .map((w) =>
                row(
                  'load:' + w.id,
                  w.role === 'owner' ? 'Projects' : 'Clients',
                  w.id === bid && data ? data.name : w.name,
                  w.role === 'owner' ? 'Owner' : w.client || 'Client',
                  w.status && w.status !== 'Active'
                    ? pill(w.status)
                    : w.id === bid
                      ? pill('Current', 'green')
                      : '',
                  w.role === 'owner' ? '' : 'blue',
                ),
              )
              .join(''),
          ) +
          (offline() || memberList.some((w) => w.role === 'owner')
            ? btn('form:new', 'New business', 'primary')
            : '') +
          (offline()
            ? btn('connection', 'Connect to server')
            : btn('form:join', 'Join with invitation')),
      )
    case 'load':
      return loadBusiness(k)
    case 'connection':
      return location.protocol === 'file:'
        ? panel(
            'Offline preview',
            notice(
              'This file works offline. To connect, use the Android app or open the web app served by your ServiceHub+ API.',
            ) + btn('close', 'Got it', 'primary'),
          )
        : edit('connection')
    case 'refresh':
      if (!offline()) setProfile(await request('/me'))
      await loadBusiness(bid, false)
      return toast('Up to date')
    case 'logout':
      if (nativePhone) {
        nativePhone.clear()
        phonePending = null
      }
      try {
        await request('/logout')
      } finally {
        demoStart()
      }
      return
    case 'emails':
      apply(await request('/emails', { bid, p: { enabled: !mailOn } }))
      return render()
    case 'verify':
      apply(await request('/verify', { bid, p: { id: k } }))
      render()
      return detail('Payments', k)
    case 'copy': {
      const tx = $('sheet').querySelector('textarea')
      tx.focus()
      tx.select()
      try {
        await navigator.clipboard.writeText(tx.value)
      } catch {
        if (!document.execCommand('copy')) return toast('Select and copy the code manually.')
      }
      return toast('Copied')
    }
  }
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]')?.dataset.act
  if (a) guard(() => clickAction(a))
  else if (e.target === $('shade') && !busy) closeSheet()
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  guard(() => submit(e.target))
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'bizSearch') $('bizRows').innerHTML = businessRows(e.target.value)
  if (e.target.id === 'search') $('rows').innerHTML = listRows(e.target.value)
})
window.shBack = () => {
  if (busy) return true
  if (modal) closeSheet()
  else if (tab !== 'Home') go('Home')
  else return false
  return true
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.shBack()
})
demoStart()
