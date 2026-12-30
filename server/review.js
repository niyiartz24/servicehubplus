import { activeDatabase } from './target.js'
// Operator-only offline settlement recording. This tool never initiates transfers.
import { openStore, id } from './store.js'
import { review, check, money } from '../shared/model.js'
process.umask(0o077)
const store = await openStore(process.env.DB_FILE || 'servicehub.sqlite', activeDatabase())
const [bid, rid, status, reference] = process.argv.slice(2)
try {
  if (!bid) {
    for (const { body } of await store.all('SELECT body FROM businesses')) {
      const b = JSON.parse(body)
      for (const r of b.requests.filter((i) => ['Requested', 'Processing'].includes(i.status)))
        console.log(
          b.name,
          b.id,
          r.id,
          money(r.amount),
          r.status,
          r.account.bank,
          '••••' + r.account.number.slice(-4),
        )
    }
  } else
    await store.transaction(async () => {
      const b = await store.read(bid)
      const r = b.requests.find((r) => r.id === rid)
      check(r, 'Unknown request')
      if (!status) {
        console.log(b.name, r.status, money(r.amount), r.account)
        return
      }
      review(b, { requestId: rid, status, reference }, id)
      await store.write(b, 'operator', 'settlement.' + status)
      console.log('Recorded', status, 'No funds moved.')
    })
} finally {
  await store.db.close()
}
