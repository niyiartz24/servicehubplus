import pg from 'pg'
import { randomBytes } from 'node:crypto'
export async function testDb(t) {
  const databaseUrl = process.env.TEST_DATABASE_URL
  if (!databaseUrl) return {}
  const namespace = 'servicehub_test_' + randomBytes(10).toString('hex')
  t.after(async () => {
    const c = new pg.Client({ connectionString: databaseUrl })
    await c.connect()
    try {
      await c.query('DROP SCHEMA IF EXISTS ' + namespace + ' CASCADE')
    } finally {
      await c.end()
    }
  })
  return { databaseUrl, namespace }
}
