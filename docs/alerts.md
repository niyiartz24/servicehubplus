# Phone alerts in the 0.4 pilot

## Background checks

Leave all FCM settings blank for this release. No new service, paid disk or always-on worker is required. The phone requests a check about once an hour when online. It also checks on enrollment, on sign-in with alerts enabled and when you tap **Check now**. The phone uses the fixed production host in Alerts.java and web/phone.js. Other origins can use the web portal without phone enrollment. Change both constants and rebuild for an alternative host.

A successful check may wake the server. Heavy use can consume free-tier resources. Monitor Render and Neon usage. Android decides when the job runs. No phone check means no guaranteed alert at a specific time. If all devices are off or disconnected for a day, a reminder can be missed. Use the optional scheduler below for independent processing.

Each signed-in phone enrolls separately. Categories apply across its account's workspaces. Preferences include billing, renewals, support and business changes. The administrator can enable platform events. Sign in at least once every seven days to renew registration. Signing out, resetting a password or turning alerts off revokes the associated registration. After expiry, sign in and check whether you need to re-enable alerts.

The phone keeps a random device credential in private app storage. The server stores a digest of that credential and ties it to a login session. Background checks cannot use the credential to read full invoices, ticket bodies or wallet data. Messages contain a short category-specific title and routing identifiers. Android shows a generic public version for private lock screens. The portal validates membership before opening records. Admin operations still require an unlocked admin session.

| Category | Example triggers |
| --- | --- |
| Invoices and payments | Invoice issued or overdue, transfer awaiting review, test payment confirmed or rejected |
| Renewals | Assignment, suspension or status change, 7, 3 and 1 calendar day before a due date |
| Support | New tickets and replies from the other party, excluding internal notes |
| Business | Client accepts an invitation, plan decisions, Premium expiry, access suspension or restoration |
| Admin | Business registration, Premium request, Premium expiry, settlement request |

Service dates use Lagos calendar days because the app stores dates without times. A one-day reminder means the day before renewal, not a precise 24-hour timer. A due date does not trigger automatic suspension. The existing service status and auto-invoicing rules still apply.

The server queues per-device events, suppresses repeats by event ID and expires delivery after 24 hours. Acknowledgments travel on the next poll. The phone also remembers its latest 250 displayed identifiers. Checks retrieve up to 50 pending events. Billing, renewal and support alerts route to the matching record when available. Subscription alerts open the plan screen and platform alerts open the admin dashboard.

## Optional independent scheduler

An authenticated phone check starts a reminder scan at most once per 15 minutes per running server process. An optional external scheduler can call the same scan when no phones are online. This endpoint is disabled until you configure a random REMINDER_JOB_KEY of at least 32 characters in Render. Put the same secret in the scheduler's secure settings. Never put it in the URL, APK, repository or chat. A sample workflow lives in docs/reminders.yml. Activate it by placing it in .github/workflows and setting the repository action secret REMINDER_JOB_KEY. Check scheduler availability and quotas first.

Use POST /jobs/reminders with an Authorization bearer token, JSON content type and an empty object. A successful response includes the count of active businesses scanned. Repeated scans use the same reminder identifiers. The scheduler can prepare alerts while the app is closed. Android still needs to check in to display them in polling mode.

## Optional Firebase transport for a later rollout

No Firebase project or key was provisioned for this build. Leave this section for later. The Firebase Messaging SDK is bundled, with automatic initialization of messaging tokens disabled. The app reads public Android configuration at sign-in. Once a project is ready, register com.synthaxlab.servicehubplus.pilot, enable the FCM HTTP v1 API, then configure the service.

| Server variable | Value |
| --- | --- |
| FCM_PROJECT_ID | Firebase project ID |
| FCM_SENDER_ID | Numeric project number |
| FCM_APP_ID | Android mobile SDK app ID from the matching client |
| FCM_API_KEY | Android client API key for this package and signing certificate |
| GOOGLE_APPLICATION_CREDENTIALS | Absolute server path to a mounted secret service account file with FCM send permissions |

Only the four public client fields are returned to the Android app. Keep private credentials on the server. Sign in again to refresh registration. Confirm **Push and background checks** in settings. Test real delivery on a phone with Google Play services before enabling this for users. The server uses HTTP v1 data messages and the app posts local notifications with the chosen channel. Scheduled background checks remain available for registration failures and deferred sends. Mobile network delivery is best effort.

## Development checks

Run npm test on SQLite and repeat with TEST_DATABASE_URL pointing at a separate disposable PostgreSQL database. For browser checks, install Playwright and Chromium locally, run npm run build, then run node tests/browser.cjs and node tests/phone-ui.cjs. The second test simulates the native bridge. It cannot verify physical device permissions, vibration or operating system scheduling. The embedded demo and web portal alone do not post native phone alerts.
