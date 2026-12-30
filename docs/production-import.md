# Moving the pilot to production

Use a separate, empty database on the same Neon branch, owned by the application's existing role. Never change the payment mode of the pilot database itself. Keep the pilot available to the operator for historical review. Do not run the import for an already operating production database.

The server preserves account IDs, password hashes, existing email verification, workspace membership, subscription tier and expiry, suspensions, tax rate, clients, projects, plans and service assignments. It clears billing history, due dates, bank settings, settlement requests, invoices, charges, checkout routes, payments, messages, sessions, old invitations and notification registrations. It does not transfer domain requests, support tickets or pending Premium requests. Internal contact and service notes remain as entered.

## Operator sequence

Use the Render service environment. Keep the original DATABASE_URL private. Set LIVE_DATABASE_NAME to the new database name, such as servicehub_live. The app uses this name only in live mode, replacing the path of the existing connection URL. Keep LIVE_CHECKOUT_ENABLED false throughout the migration. Check that there are no other pilot writers. Use one deployment per step and wait for each to become live.

1. In test mode, set ACCOUNT_IMPORT to inventory to view aggregate counts in private logs. Prepare the live Paystack configuration privately on Render.
2. Set ACCOUNT_IMPORT to rehearse. The importer reads the pilot in a read-only transaction, runs a full migration on the empty database and rolls it back. Check the counts and the target. A failed deployment leaves the previous service running.
3. Before applying, deploy with MIGRATION_PAUSE set to true and ACCOUNT_IMPORT off or rehearse. Confirm /payment-status reports maintenance and wait for the old instance to drain. Stop any external writers too.
4. Keep the pause active. Deploy with ACCOUNT_IMPORT set to apply. The importer commits only after matching the selected records and checking the empty ledger. It then reads the committed data again. Repeating apply on an existing schema only verifies it. Confirm the verified log and check both databases before switching. With the service still paused, investigate mismatches without deleting either database.
5. Set ACCOUNT_IMPORT to off, PAYMENT_MODE to live, MIGRATION_PAUSE to false and LIVE_CHECKOUT_ENABLED to false together. Keep LIVE_DATABASE_NAME set. Verify /healthz and /payment-status. Follow the separate live payments guide for beneficiary onboarding. Never run a test build against the live database.

Until the switch, a failed migration can be abandoned by restoring test mode, ACCOUNT_IMPORT off and MIGRATION_PAUSE false. After users start creating production data, preserve production writes and reconcile before any rollback. No automatic synchronization runs between databases.

Users sign in again in v0.5.1 or the web portal. Issue fresh invites if necessary. Review each imported service under Services, enter the correct renewal date, choose the correct status and save. Automatic billing starts disabled. Cancelled services remain cancelled and all others start suspended.

## Local regression test

Run npm test with TEST_DATABASE_URL and MIGRATION_TEST_URL set to a disposable PostgreSQL instance on 127.0.0.1. The migration test requires CREATEDB and creates two temporary databases. Never use customer credentials in tests.
