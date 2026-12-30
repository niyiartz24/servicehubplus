import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paymentConfig } from '../server/payment-config.js'
const env = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://localhost/mock',
  PAYSTACK_TEST_KEY: 'sk_test_mock',
  PAYSTACK_LIVE_KEY: 'sk_live_mock',
}
test('Production does not enable real charges just because a key is present', () => {
  assert.deepEqual(paymentConfig(env), { mode: 'test', key: 'sk_test_mock' })
  const live = { ...env, PAYMENT_MODE: 'live' }
  assert.equal(paymentConfig(live).paused, true)
  assert.equal(paymentConfig({ ...live, LIVE_CHECKOUT_ENABLED: 'true' }).paused, false)
  for (const change of [
    { NODE_ENV: 'development' },
    { PAYSTACK_LIVE_KEY: 'sk_test_mock' },
    { PAYMENT_MODE: 'typo' },
    { DATABASE_URL: '' },
    { LOCAL_MAIL: 'console' },
  ])
    assert.throws(() => paymentConfig({ ...live, ...change }))
})
import { pinMode } from '../server/payment-guard.js'
import { openStore } from '../server/store.js'
import { testDb } from './database.js'
test('A populated pilot refuses live startup and its records remain intact', async (t) => {
  const store = await openStore(':memory:', ...(await dbArgs(t)))
  try {
    await store.exec('INSERT INTO businesses VALUES(?,?)', 'old', '{}')
    await assert.rejects(pinMode(store, 'live'), /Payment mode conflict/)
    await pinMode(store, 'test')
    assert.equal((await store.get('SELECT bid FROM businesses')).bid, 'old')
  } finally {
    await store.db.close()
  }
})
async function dbArgs(t) {
  const { databaseUrl, namespace } = await testDb(t)
  return [databaseUrl, namespace]
}
test('A live database cannot be opened as a test deployment', async (t) => {
  const store = await openStore(':memory:', ...(await dbArgs(t)))
  try {
    await pinMode(store, 'live')
    await pinMode(store, 'live')
    await assert.rejects(pinMode(store, 'test'), /Payment mode conflict/)
  } finally {
    await store.db.close()
  }
})

test('Subaccount mappings must identify different business beneficiaries', () => {
  const live = { ...env, PAYMENT_MODE: 'live' }
  const one = '10101010-1010-4010-8010-101010101010'
  const two = '10101010-1010-4010-8010-101010101011'
  const config = routes => paymentConfig({ ...live, PAYSTACK_DESTINATIONS: JSON.stringify(routes) })
  assert.equal(config({ [one]: 'ACCT_valid' }).destinations.get(one), 'ACCT_valid')
  assert.throws(() => config({ [one]: 'ACCT_valid', [two]: 'ACCT_valid' }))
  assert.throws(() => config({ [one]: 'bogus' }))
  assert.throws(() => config({ invalid: 'ACCT_valid' }))
})
