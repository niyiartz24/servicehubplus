import { workspace, act, today, offset, stateFor, reminders, verifyWallet, check } from './model.js'
let seq = 0
const id = () => 'D' + (++seq).toString(36).toUpperCase().padStart(5, '0')
const boss = { uid: 'businessOwner', role: 'owner' }
function example(name, direct) {
  const b = workspace(id(), name)
  const day = today(),
    back = (n) => offset(day, -n)
  const action = (op, p, dt = day) => act(b, boss, op, p, id, dt)
  const run = (op, p, dt) => {
    action(op, p, dt)
    return b[
      {
        client: 'clients',
        plan: 'plans',
        project: 'projects',
        assign: 'services',
        invoice: 'invoices',
      }[op]
    ][0]
  }
  const account = { bank: 'Demo Bank', holder: name, number: '0000000000' }
  action('settings', { ...account, name, route: direct ? 'Bank' : 'Wallet' })
  const names = direct
    ? ['Aster Studio', 'Grove & Co.']
    : ['Luma Design', 'Bloom Market', 'Orbit Labs', 'Northline', 'Kite Studio']
  const clients = names.map((name, i) =>
    run('client', { name, email: 'client' + i + '@example.test' }, back(46)),
  )
  const plans = [
    ['Managed hosting', 'Hosting', 35000],
    ['Domain renewal', 'Domain', 24000],
    ['Cloud database', 'Database', 18500],
    ['Web care', 'Maintenance', 12000],
  ].map(([name, type, amount]) =>
    run('plan', { name, type, amount, cycle: type === 'Domain' ? 'Yearly' : 'Monthly' }, back(44)),
  )
  const projects = clients.map((c) =>
    run('project', { name: c.name + ' web', clientId: c.id }, back(43)),
  )
  const add = (j, i, n, amount) =>
    run(
      'assign',
      {
        name: plans[i].name,
        planId: plans[i].id,
        projectId: projects[j].id,
        start: back(40),
        due: offset(day, n),
        amount,
      },
      back(40),
    )
  const a = add(0, 0, 3),
    d = add(1, 1, 6),
    expired = add(0, 2, -2)
  if (!direct) {
    add(2, 0, 18)
    add(3, 3, 16)
    add(4, 2, 24)
    add(2, 3, 19)
    add(1, 0, 22, 34000)
  }
  for (const [i, amount, days] of [
    [1, 24000, 20],
    [0, 35000, 10],
    [1, 30000, 5],
    [0, 35000, 1],
  ]) {
    const inv = run(
      'invoice',
      {
        clientId: clients[i].id,
        label: i ? 'Website maintenance' : 'Hosting renewal',
        amount,
        due: back(days),
      },
      back(days),
    )
    if (direct) {
      const t = action('transfer', { id: inv.id, reference: 'DEMO-' + id() }, back(days))
      action('confirm', { id: t.id }, back(days))
    } else {
      const p = action('checkout', { id: inv.id }, back(days))
      verifyWallet(
        b,
        p.ref,
        { reference: p.ref, currency: 'NGN', amount: p.amount, status: 'success', fees: amount },
        id,
        back(days),
      )
    }
  }
  b.events.forEach((e) => e.seen.push(boss.uid))
  action('renew', { id: expired.id }, back(4))
  action('renew', { id: d.id })
  action('renew', { id: a.id })
  if (direct) action('transfer', { id: b.invoices[0].id, reference: 'DEMO-' + id() })
  action('domain', { name: 'lumaworks.example', clientId: clients[0].id })
  act(
    b,
    { role: 'client', uid: 'client', clientId: clients[0].id },
    'ticket',
    {
      title: 'Increase storage',
      serviceId: a.id,
      text: 'Can we move our site to a larger hosting plan?',
    },
    id,
  )
  reminders(b, day, id)
  return { b, client: clients[0].id }
}
export function sandbox(saved) {
  if (saved) seq = Math.max(seq, saved.seq)

  const items = saved?.items || [example('Indigo Works', false), example('Cedar Digital', true)]
  function choices() {
    return items.flatMap(({ b }) =>
      [
        boss,
        ...b.clients
          .filter((c) => c.enabled)
          .reverse()
          .map((c) => ({ uid: 'client' + c.id, role: 'client', clientId: c.id })),
      ].map((actor, i) => ({
        id: b.id + actor.role + (actor.clientId || ''),
        bid: b.id,
        name: b.name,
        role: actor.role,
        actor,
        client: actor.clientId ? b.clients.find((c) => c.id === actor.clientId).name : '',
      })),
    )
  }
  function call(key, op, p = {}) {
    const { actor, bid } = choices().find((e) => e.id === key)
    const item = items.find((it) => it.b.id === bid)
    const b = JSON.parse(JSON.stringify(item.b))
    if (!op) reminders(b, today(), id)
    if (op) {
      check(
        op !== 'invite',
        'Use the workspace switcher to try the demo client. Real invitations need the API.',
      )
      const charge = act(b, actor, op, p, id)
      if (op === 'checkout')
        verifyWallet(
          b,
          charge.ref,
          {
            reference: charge.ref,
            currency: 'NGN',
            amount: charge.amount,
            status: 'success',
            fees: Math.floor(charge.amount / 100),
          },
          id,
        )
      reminders(b, today(), id)
      b.revision++
    }
    const state = stateFor(b, actor)
    item.b = b

    return { state }
  }
  function add(name) {
    const b = workspace(id(), name)
    const w = { id: b.id + boss.role, name: b.name, role: boss.role, actor: boss }
    items.push({ b })

    return w.id
  }
  return {
    get businesses() {
      return choices()
    },
    call,
    add,
    snapshot: () => ({ seq, items }),
  }
}
