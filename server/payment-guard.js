// Pin each database to one payment environment. Legacy workspaces always belong to test.
// This uses the same transaction and schema as the rest of the API.
import { check } from '../shared/model.js'
export async function pinMode(store, mode) {
  await store.transaction(async () => {
    const populated = await store.get('SELECT 1 AS present FROM businesses LIMIT 1')
    await store.exec(
      'INSERT INTO payment_environment(slot,mode) VALUES(1,?) ON CONFLICT DO NOTHING',
      populated ? 'test' : mode,
    )
    const pin = await store.get('SELECT mode FROM payment_environment WHERE slot=1')
    check(
      pin.mode === mode,
      'Payment mode conflict. Keep the pilot database in test mode and use a separate empty database for live payments.',
      409,
    )
  })
}
