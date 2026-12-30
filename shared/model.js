// Shared validation and business logic. The API always supplies the actor and the workspace.
export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(ok, message = 'Invalid request', status = 400) {
  if (!ok) throw new Problem(message, status)
}
export function txt(value, label, max = 120, required = true) {
  const x = typeof value === 'string' ? value.trim() : ''
  check(!required || x, label + ' is required')
  check(x.length <= max && !/[\x00-\x08\x0b-\x1f]/.test(x), 'Check ' + label.toLowerCase())
  return x
}
export function email(value) {
  const x = txt(value, 'Email', 240).toLowerCase()
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x), 'Enter a valid email')
  return x
}
export const types = [
  'Domain',
  'Hosting',
  'Database',
  'Maintenance',
  'SSL',
  'Email hosting',
  'Other',
]
export const cycles = ['Monthly', 'Quarterly', 'Yearly', 'One time', 'Custom']
export const phases = ['Active', 'Pending', 'Suspended', 'Cancelled', 'Expired', 'Expiring']
export const ticketStates = ['Open', 'In progress', 'Waiting for client', 'Resolved', 'Closed']
export const domainStates = [
  'Pending',
  'Checking',
  'Available',
  'Unavailable',
  'Payment pending',
  'Purchased',
  'Active',
  'Rejected',
]
export const pick = (v, list) => {
  check(list.includes(v), 'Choose a valid option')
  return v
}
export function cents(s, zero = false) {
  const x = String(s ?? '').trim()
  check(/^\d{1,10}(\.\d{1,2})?$/.test(x), 'Enter a naira amount with up to two decimal places')
  const [base, frac = ''] = x.split('.')
  const n = Number(base) * 100 + Number(frac.padEnd(2, '0'))
  check(zero || n > 0, 'Amount must be positive')
  return n
}
export const money = (n) =>
  '₦' +
  (n / 100).toLocaleString('en-NG', {
    maximumFractionDigits: 2,
    minimumFractionDigits: n % 100 ? 2 : 0,
  })
export const today = (ts = Date.now()) => new Date(ts + 3600000).toISOString().slice(0, 10)
export const offset = (day, n) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
export const next = (day, cycle, days = 0) => {
  if (cycle === 'Custom') return offset(day, days)
  if (cycle === 'One time') return ''
  const t = new Date(day)
  const m = t.getUTCMonth() + { Monthly: 1, Quarterly: 3, Yearly: 12 }[cycle]
  const end = new Date(Date.UTC(t.getUTCFullYear(), m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(t.getUTCFullYear(), m, Math.min(t.getUTCDate(), end)))
    .toISOString()
    .slice(0, 10)
}
export const date = (v) => {
  check(
    typeof v === 'string' &&
      /^20\d\d-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      offset(v, 0) === v,
    'Use a valid date (YYYY-MM-DD)',
  )
  return v
}
const custom = (p) => {
  if (p.cycle !== 'Custom') return 0
  const n = Number(p.days)
  check(Number.isInteger(n) && n > 0 && n <= 3650, 'Enter 1 to 3650 days')
  return n
}
export const byId = (arr, id) => {
  const x = arr.find((r) => r.id === id)
  check(x, 'Record unavailable', 404)
  return x
}
const validateAccount = (p) => {
  const number = txt(p.number, 'Account number', 10)
  check(/^\d{10}$/.test(number), 'Account number must be 10 digits')
  return { bank: txt(p.bank, 'Bank'), holder: txt(p.holder, 'Account name'), number }
}
export const sum = (list, fn) => list.reduce((s, x) => s + fn(x), 0)
export function ledger(b) {
  const eligible = b.payments.filter((p) => p.route === 'Wallet' && p.status === 'Paid')
  const gross = sum(eligible, (p) => p.amount),
    fees = sum(eligible, (p) => p.fee),
    commission = sum(eligible, (p) => p.commission ?? 0)
  const reserved = sum(
    b.requests.filter((r) => ['Requested', 'Processing'].includes(r.status)),
    (r) => r.amount,
  )
  const paid = sum(
    b.requests.filter((r) => r.status === 'Settled'),
    (r) => r.amount,
  )
  return {
    gross,
    fees,
    commission,
    net: gross - fees - commission,
    reserved,
    paid,
    available: gross - fees - commission - reserved - paid,
  }
}
export function workspace(id, name) {
  return {
    id,
    name: txt(name, 'Business name', 60),
    route: 'Wallet',
    tax: 0,
    account: null,
    revision: 0,
    clients: [],
    projects: [],
    plans: [],
    services: [],
    invoices: [],
    payments: [],
    requests: [],
    domains: [],
    tickets: [],
    events: [],
  }
}
export const notify = (b, id, title, clientId, section, at = today(), record, headline) => {
  b.events.unshift({
    id,
    title,
    clientId,
    section,
    at,
    seen: [],
    ...(record ? { record } : {}),
    ...(headline ? { headline } : {}),
  })
}
export function stateFor(b, who) {
  const owner = who.role === 'owner',
    c = who.clientId
  check(
    owner || (who.role === 'client' && c && byId(b.clients, c).enabled),
    'Access unavailable',
    403,
  )
  const scoped = (rows) => rows.filter((r) => owner || r.clientId === c)
  const common = {
    id: b.id,
    name: b.name,
    revision: b.revision,
    role: who.role,
    clientId: c,
    projects: scoped(b.projects),
    services: scoped(b.services),
    invoices: scoped(b.invoices),
    payments: scoped(b.payments),
    domains: scoped(b.domains),
    tickets: scoped(b.tickets),
    events: b.events
      .filter((e) => owner || e.clientId === c)
      .map(({ seen, ...e }) => ({ ...e, read: seen.includes(who.uid) })),
  }
  if (owner)
    return {
      ...common,
      route: b.route,
      account: b.account,
      tax: b.tax,
      clients: b.clients,
      plans: b.plans,
      requests: b.requests,
      wallet: ledger(b),
    }
  return {
    ...common,
    clients: [{ id: c, name: byId(b.clients, c).name }],
    plans: [],
    services: common.services.map(({ internal, provider, history, planId, ...s }) => s),
    tickets: common.tickets.map((t) => ({ ...t, messages: t.messages.filter((m) => !m.internal) })),
    payments: common.payments.map(({ fee, commission, checkoutPlan, ...p }) => p),
  }
}
export function cycleStatus(b, day = today(), id) {
  let changed = false
  for (const s of b.services) {
    if (!s.due || !['Active', 'Expiring', 'Expired'].includes(s.status)) continue
    const status = s.due < day ? 'Expired' : s.due <= offset(day, 14) ? 'Expiring' : 'Active'
    if (status !== s.status) {
      s.status = status
      changed = true
      s.history.unshift({ at: day, action: status })
      notify(
        b,
        id(),
        s.name + ' · ' + status,
        s.clientId,
        'Services',
        day,
        s.id,
        'Service ' + status.toLowerCase(),
      )
    }
  }
  for (const i of b.invoices)
    if (i.status === 'Pending' && i.due < day) {
      changed = true
      i.status = 'Overdue'
      notify(b, id(), i.code + ' is overdue', i.clientId, 'Invoices', day, i.id, 'Invoice overdue')
    }
  return changed
}
const unpaid = (i) => ['Pending', 'Overdue'].includes(i.status)
function bill(b, info, id, day) {
  check(b.route === 'Wallet' || b.account, 'Set up a business account first')
  const tax = Math.round((info.base * b.tax) / 10000)
  const i = {
    ...info,
    id: id(),
    code: 'INV-' + String(b.invoices.length + 1).padStart(4, '0'),
    at: day,
    tax,
    amount: info.base + tax,
    route: b.route,
    account: b.route === 'Bank' ? { ...b.account } : null,
    status: info.due < day ? 'Overdue' : 'Pending',
  }
  b.invoices.unshift(i)
  notify(
    b,
    id(),
    i.code + ' issued · ' + money(i.amount),
    i.clientId,
    'Invoices',
    day,
    i.id,
    i.status === 'Overdue' ? 'Invoice overdue' : 'New invoice',
  )
  return i
}
export function receipt(b, p, id, day) {
  if (p.status === 'Paid') return
  const i = byId(b.invoices, p.invoiceId)
  check(
    p.status === 'Pending' &&
      p.route === i.route &&
      p.amount === i.amount &&
      p.clientId === i.clientId,
    'Payment mismatch',
    409,
  )
  if (!unpaid(i)) {
    p.status = 'Review'
    notify(b, id(), 'Duplicate receipt requires review · ' + i.code, null, 'Payments', day)
    return
  }
  p.status = 'Paid'
  p.paidAt = day
  i.status = 'Paid'
  i.paidAt = day
  for (const alt of b.payments)
    if (alt.invoiceId === i.id && alt.status === 'Pending') alt.status = 'Superseded'
  if (i.serviceId) {
    const s = byId(b.services, i.serviceId)
    if (i.cycle !== 'One time') s.due = next(s.due && s.due > day ? s.due : day, i.cycle, i.days)
    if (s.status !== 'Cancelled' && s.status !== 'Suspended') s.status = 'Active'
    s.history.unshift({
      at: day,
      action: 'Paid · ' + i.code + (s.due ? ' · through ' + s.due : ''),
    })
  }
  if (i.domainId) byId(b.domains, i.domainId).status = 'Paid'
  notify(
    b,
    id(),
    'Payment verified · ' + i.code,
    i.clientId,
    'Payments',
    day,
    p.id,
    p.live ? 'Payment confirmed' : 'Test payment confirmed',
  )
}
export function verifyWallet(b, ref, data, id, day = today()) {
  const p = b.payments.find((p) => p.ref === ref && p.route === 'Wallet')
  check(
    p &&
      data &&
      data.reference === ref &&
      data.currency === 'NGN' &&
      data.amount === p.amount &&
      data.status === 'success' &&
      Number.isSafeInteger(data.fees) &&
      data.fees >= 0 &&
      data.fees <= p.amount - (p.commission ?? 0),
    'Payment has not been verified',
    409,
  )
  if (p.status === 'Paid') return
  check(p.status === 'Pending', 'Payment requires review', 409)
  p.fee = data.fees
  receipt(b, p, id, day)
}
export function review(b, p, id, day = today()) {
  const request = byId(b.requests, p.requestId)
  const decision = pick(p.status, ['Processing', 'Rejected', 'Settled'])
  check(
    (request.status === 'Requested' && decision !== 'Settled') ||
      (request.status === 'Processing' && decision !== 'Processing'),
    'Invalid settlement transition',
    409,
  )
  if (decision === 'Settled') {
    const ref = txt(p.reference, 'External payment reference')
    check(!b.requests.some((r) => r.reference === ref), 'Reference already recorded')
    request.reference = ref
  }
  request.status = decision
  request.updated = day
  notify(
    b,
    id(),
    'Settlement ' + decision.toLowerCase() + ' · ' + money(request.amount),
    null,
    'Wallet',
    day,
  )
}
// Run on a transaction-local copy. A failed command must discard the copy.
export function act(b, who, op, p, id, day = today()) {
  const owner = who.role === 'owner',
    c = who.clientId
  const own = () => check(owner, 'Only business owners can do that', 403)
  check(
    owner || (who.role === 'client' && c && byId(b.clients, c).enabled),
    'Access unavailable',
    403,
  )
  const find = (rows, key) => {
    const r = byId(rows, key)
    check(owner || r.clientId === c, 'Record unavailable', 404)
    return r
  }
  const target = () => byId(b.clients, owner ? p.clientId : c).id
  const event = (msg, clientId, section, record, headline) =>
    notify(b, id(), msg, clientId, section, day, record, headline)
  const save = (arr, data) => {
    const item = { id: id(), at: day, ...data }
    arr.unshift(item)
    return item
  }
  const note = (v) => txt(v, 'Notes', 1600, false)
  switch (op) {
    case 'read':
      for (const e of b.events)
        if ((owner || e.clientId === c) && !e.seen.includes(who.uid)) e.seen.push(who.uid)
      break
    case 'client': {
      own()
      const data = {
        name: txt(p.name, 'Client name'),
        email: email(p.email),
        contact: txt(p.contact, 'Contact', 100, false),
        phone: txt(p.phone, 'Phone', 25, false),
        internal: note(p.internal),
      }
      check(
        !b.clients.some((r) => r.id !== p.id && r.email === data.email),
        'That email is already used for this business',
      )
      if (p.id) {
        const row = find(b.clients, p.id)
        check(row.email === data.email, 'The login email cannot be edited')
        Object.assign(row, data)
      } else save(b.clients, { ...data, enabled: true })
      break
    }
    case 'toggleClient': {
      own()
      const r = find(b.clients, p.id)
      r.enabled = !r.enabled
      break
    }
    case 'project': {
      own()
      const url = txt(p.url, 'Project URL', 240, false)
      check(!url || /^https?:\/\/[^\s]+$/i.test(url), 'Use a full URL beginning with https://')
      save(b.projects, {
        clientId: target(),
        name: txt(p.name, 'Project name'),
        url,
        description: note(p.description),
      })
      break
    }
    case 'plan': {
      own()
      const data = {
        type: pick(p.type, types),
        name: txt(p.name, 'Plan name'),
        amount: cents(p.amount),
        cycle: pick(p.cycle, cycles),
        days: custom(p),
        limits: txt(p.limits, 'Limits', 100, false),
        description: note(p.description),
      }
      if (p.id) {
        const row = find(b.plans, p.id)
        check(
          data.type === row.type || !b.services.some((s) => s.planId === row.id),
          'An assigned plan must keep its original type',
        )
        Object.assign(row, data)
      } else save(b.plans, { ...data, enabled: true })
      break
    }
    case 'togglePlan': {
      own()
      const r = find(b.plans, p.id)
      r.enabled = !r.enabled
      break
    }
    case 'assign': {
      own()
      const project = find(b.projects, p.projectId),
        plan = find(b.plans, p.planId)
      check(plan.enabled, 'Choose an active plan')
      const cycle = pick(p.cycle || plan.cycle, cycles)
      const days = p.cycle ? custom(p) : plan.days
      const start = date(p.start || day)
      const due = cycle === 'One time' ? '' : p.due ? date(p.due) : next(start, cycle, days)
      check(!due || due >= start, 'Billing date precedes the start date')
      const name = txt(p.name || plan.name, 'Service name')
      save(b.services, {
        clientId: project.clientId,
        projectId: project.id,
        planId: plan.id,
        type: plan.type,
        name,
        start,
        due,
        cycle,
        days,
        amount: p.amount ? cents(p.amount) : plan.amount,
        status: pick(p.status || 'Active', phases),
        auto: p.auto === true,
        usage: txt(p.usage || plan.limits, 'Usage', 100, false),
        provider: note(p.provider),
        internal: note(p.internal),
        history: [{ at: day, action: 'Service assigned' }],
      })
      event(name + ' assigned', project.clientId, 'Services', b.services[0].id, 'Service assigned')
      break
    }
    case 'service': {
      own()
      const s = find(b.services, p.id),
        plan = find(b.plans, p.planId || s.planId)
      check(
        plan.type === s.type && (plan.id === s.planId || plan.enabled),
        'Choose an active plan of the same type',
      )
      const cycle = pick(p.cycle, cycles),
        due = cycle === 'One time' ? '' : date(p.due)
      check(!due || due >= s.start, 'Check the next billing date')
      const amount = cents(p.amount)
      if (b.invoices.some((i) => i.serviceId === s.id && unpaid(i)))
        check(
          amount === s.amount &&
            due === s.due &&
            cycle === s.cycle &&
            custom(p) === s.days &&
            plan.id === s.planId,
          'Resolve the open invoice before changing billing',
        )
      Object.assign(s, {
        name: txt(p.name, 'Service name'),
        planId: plan.id,
        cycle,
        days: custom(p),
        due,
        amount,
        auto: p.auto === true,
        status: pick(p.status, phases),
        usage: txt(p.usage, 'Usage', 100, false),
        provider: note(p.provider),
        internal: note(p.internal),
      })
      s.history.unshift({
        at: day,
        action: 'Edited · ' + s.status + ' · ' + money(s.amount) + ' · ' + s.cycle,
      })
      event(
        'Updated · ' + s.name,
        s.clientId,
        'Services',
        s.id,
        s.status === 'Suspended' ? 'Service suspended' : 'Service updated',
      )
      break
    }
    case 'renew': {
      const s = find(b.services, p.id)
      check(
        !['Suspended', 'Cancelled'].includes(s.status),
        'This service is unavailable for renewal',
      )
      check(
        !b.invoices.some((i) => i.serviceId === s.id && unpaid(i)),
        'There is already an open invoice for this service',
      )
      check(
        s.cycle !== 'One time' ||
          !b.invoices.some((i) => i.serviceId === s.id && i.status === 'Paid'),
        'This one-time service has already been paid',
      )
      bill(
        b,
        {
          clientId: s.clientId,
          serviceId: s.id,
          label: s.name,
          base: s.amount,
          due: s.due && s.due > day ? s.due : day,
          cycle: s.cycle,
          days: s.days,
        },
        id,
        day,
      )
      break
    }
    case 'invoice': {
      own()
      bill(
        b,
        {
          clientId: target(),
          label: txt(p.label, 'Description'),
          base: cents(p.amount),
          due: date(p.due),
        },
        id,
        day,
      )
      break
    }
    case 'cancel': {
      own()
      const i = find(b.invoices, p.id)
      check(
        unpaid(i) && !b.payments.some((p) => p.invoiceId === i.id && p.status === 'Pending'),
        'Only unpaid invoices without an active payment can be cancelled',
      )
      i.status = 'Cancelled'
      if (i.domainId) find(b.domains, i.domainId).status = 'Available'
      event(i.code + ' cancelled', i.clientId, 'Invoices', i.id, 'Invoice cancelled')
      break
    }
    case 'transfer':
    case 'checkout': {
      const i = find(b.invoices, p.id)
      check(unpaid(i), 'This invoice is closed', 409)
      check(
        i.route === (op === 'transfer' ? 'Bank' : 'Wallet'),
        'Use the payment method on this invoice',
      )
      const current = b.payments.find((x) => x.invoiceId === i.id && x.status === 'Pending')
      if (current) {
        check(op === 'checkout', 'A transfer is already awaiting review', 409)
        return current
      }
      const ref = op === 'transfer' ? txt(p.reference, 'Bank reference', 90) : 'SHP-' + id()
      check(
        !b.payments.some((t) => t.ref.toLowerCase() === ref.toLowerCase()),
        'Reference already recorded',
        409,
      )
      const pay = save(b.payments, {
        invoiceId: i.id,
        clientId: i.clientId,
        amount: i.amount,
        ref,
        code: i.code,
        route: i.route,
        status: 'Pending',
        fee: 0,
      })
      if (op === 'transfer')
        event(
          'Transfer awaiting review · ' + i.code,
          null,
          'Payments',
          b.payments[0].id,
          'Transfer awaiting review',
        )
      return pay
    }
    case 'confirm':
    case 'reject': {
      own()
      const r = find(b.payments, p.id)
      check(
        r.route === 'Bank' && r.status === 'Pending',
        'Only pending direct bank transfers can be reviewed',
        409,
      )
      if (op === 'confirm') receipt(b, r, id, day)
      else {
        r.status = 'Rejected'
        event('Transfer rejected · ' + r.code, r.clientId, 'Payments', r.id, 'Transfer rejected')
      }
      break
    }
    case 'settings': {
      own()
      const rate = cents(p.tax || '0', true)
      check(rate <= 10000, 'Maximum tax is 100%')
      b.tax = rate
      b.name = txt(p.name, 'Business name', 60)
      if (p.number || p.holder || p.bank) b.account = validateAccount(p)
      b.route = pick(p.route, ['Wallet', 'Bank'])
      check(b.route !== 'Bank' || b.account, 'Enter your business bank details')
      event('Business settings updated', null, 'Settings')
      break
    }
    case 'settle': {
      own()
      check(b.account, 'Register a business account in Settings first')
      const amount = cents(p.amount)
      check(ledger(b).available >= amount, 'Amount exceeds unrequested earnings', 409)
      save(b.requests, { amount, account: { ...b.account }, status: 'Requested' })
      event('Settlement requested · ' + money(amount), null, 'Wallet')
      break
    }
    case 'domain': {
      const name = txt(p.name, 'Domain', 190).toLowerCase()
      check(
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name),
        'Enter a domain like business.com.ng',
      )
      const clientId = target()
      check(
        !b.domains.some(
          (d) =>
            d.name === name &&
            d.clientId === clientId &&
            !['Unavailable', 'Rejected'].includes(d.status),
        ),
        'You already have a request for this domain',
      )
      save(b.domains, { name, clientId, status: 'Pending' })
      event('Domain requested · ' + name, clientId, 'Domains')
      break
    }
    case 'domainStatus': {
      own()
      const d = find(b.domains, p.id)
      const status = pick(p.status, domainStates)
      check(
        !b.invoices.some((i) => i.domainId === d.id && unpaid(i)),
        'Resolve the domain invoice first',
      )
      if (status === 'Payment pending') {
        check(
          !b.invoices.some((i) => i.domainId === d.id && i.status === 'Paid'),
          'This request has been paid',
        )
        const i = bill(
          b,
          {
            clientId: d.clientId,
            domainId: d.id,
            label: 'Domain · ' + d.name,
            base: cents(p.amount),
            due: offset(day, 7),
          },
          id,
          day,
        )
        d.invoiceId = i.id
      }
      d.status = status
      event(d.name + ' · ' + status, d.clientId, 'Domains')
      break
    }
    case 'ticket': {
      const clientId = target()
      if (p.serviceId)
        check(
          find(b.services, p.serviceId).clientId === clientId,
          'Choose a service for this client',
        )
      const title = txt(p.title, 'Subject')
      save(b.tickets, {
        clientId,
        title,
        serviceId: p.serviceId || '',
        priority: pick(p.priority || 'Normal', ['Low', 'Normal', 'High']),
        status: 'Open',
        messages: [{ at: day, text: txt(p.text, 'Message', 2000), by: who.role, internal: false }],
      })
      event('Support · ' + title, clientId, 'Support', b.tickets[0].id, 'New support ticket')
      break
    }
    case 'reply': {
      const t = find(b.tickets, p.id)
      const text = txt(p.text, 'Reply', 2000, !owner)
      const internal = owner && p.internal === true
      if (text) t.messages.push({ at: day, text, by: who.role, internal })
      t.status = owner ? pick(p.status || t.status, ticketStates) : 'Open'
      event(
        'Ticket updated · ' + t.title,
        internal ? null : t.clientId,
        'Support',
        t.id,
        'Support ticket updated',
      )
      break
    }
    default:
      check(false, 'Unsupported action')
  }
}
export function reminders(b, day, id) {
  let changed = cycleStatus(b, day, id)
  for (const s of b.services)
    if (
      s.auto &&
      s.status === 'Expiring' &&
      s.cycle !== 'One time' &&
      !b.invoices.some((i) => i.serviceId === s.id && unpaid(i))
    ) {
      act(b, { role: 'owner' }, 'renew', { id: s.id }, id, day)
      changed = true
    }
  return changed
}
