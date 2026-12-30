import { activeDatabase } from './target.js'
// Platform operator inventory. Does not print client profiles, bank data or earnings.
import { openStore } from './store.js'
process.umask(0o077)
const store = await openStore(process.env.DB_FILE || 'servicehub.sqlite', activeDatabase())
try {
  const rows = (await store.all('SELECT bid, body FROM businesses')).map(({ bid, body }) => {
    const b = JSON.parse(body)
    return {
      bid,
      business: b.name,
      clients: b.clients.length,
      projects: b.projects.length,
      services: b.services.length,
    }
  })
  console.table(rows)
} finally {
  await store.db.close()
}
