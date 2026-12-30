# ServiceHub+ 0.5.1 · SynthaxLab pilot

This release includes the Android client, web portal and Node.js API. It uses the existing PostgreSQL database on the hosted service. Payments default to test mode. Read [LIVE-PAYMENTS.md](LIVE-PAYMENTS.md) before a controlled launch. The pilot instructions below use test mode throughout. Each business gets its own workspace and plan.

## Try phone alerts first

1. Install the APK. Before signing in, tap **Test Android notification** and allow notifications. Look in the Android notification tray.
2. Tap **Test in background · 1 min** and return to the home screen. Android schedules a second local alert. This test uses neither your server nor Firebase. Power management may delay it.
3. After deploying the v0.5 backend, connect to [ServiceHub+](https://servicehub-plus-free.onrender.com), sign in and choose **More → Android notifications**. Pick categories and tap **Enable on this phone**. The admin category requires a separate email challenge on first enrollment. An older server supports local tests only.
4. Use a second account to send a support ticket, issue a test invoice or reply. On the recipient phone, tap **Check now**. Confirm the last successful check time changes. Tap the resulting Android alert to open the matching record. If the app has restarted, sign in with the recipient account. Use the same check after leaving the app in the background.
5. In **Sound, vibration and lock screen**, adjust each Android channel. Quiet mode, battery saving, force-stop, data settings and device policies may delay or block alerts. The sample uses the business channel. Lock-screen visibility follows system preferences.

[Notification controls](docs/phone.png) · [Technical notes and optional scheduling](docs/alerts.md)

## Updating your existing test service

1. Back up the current database and note the current Git commit. Keep the same Neon database, schema and Render service. Avoid editing real customer records during the upgrade. New tables are added on startup. When upgrading from v0.2.2, existing businesses start Active on Free, and existing logins, clients, invoices and balances stay in place. Existing v0.3 plans and suspension decisions are preserved.
2. In [Render](https://dashboard.render.com), open **servicehub-plus-free → Environment**. Keep the current DATABASE_URL. Set the four values below before deploying the new code. Store secrets in Render only. Leave LOCAL_MAIL unset. Leave the old OWNER_SIGNUP_CODE in place until the old server is retired, then remove it. Version 0.4 ignores it.
3. Extract the source ZIP. Merge its contents into the root of the existing repository connected to Render, preserving any independent changes. The package.json and render.yaml files belong at the root. Commit the files on the deployment branch. Do not commit an .env file, database, APK or signing key. Keep the existing Free web service and Node 24. The build command is `npm ci --omit=dev --ignore-scripts && npm run build` and the start command is `npm start`.
4. Deploy the new commit. Visit [the health endpoint](https://servicehub-plus-free.onrender.com/healthz) for a process check. The expected response is `{"ok":true}`. Also open [the web portal](https://servicehub-plus-free.onrender.com) and check the welcome screen shows v0.5. The health endpoint alone cannot verify the release, email delivery or database contents.
5. Sign in with your admin email or create an owner account using it. Check that your existing workspace still opens. Go to **More → SynthaxLab admin → Send admin code**. Enter the new code from your inbox. Unlocking lasts 30 minutes in this session. You can also open the admin panel from a suspended workspace.
6. Test with a second inbox you control. Create a separate business, check that its workspace is empty, and submit a Premium request. In the admin dashboard, open **Requests**, select the business and grant one month. Refresh the second account. Suspend that test business and confirm it loses access, then restore it. Verify the APK on an Android device before changing the public download link and signup instructions.

| Setting | Value |
| --- | --- |
| SUPER_ADMIN_EMAIL | Your private administrator inbox. Use an address you control exclusively. The matching account must also pass a separate email challenge for admin actions. |
| RESEND_API_KEY | A server-side sending key from [Resend](https://resend.com/api-keys). |
| EMAIL_FROM | An approved sender address on your verified sending domain. Check external recipient delivery before announcing registration. |
| APPROVAL_MODE | `auto` activates new businesses after verification. Optional `manual` queues future non-admin businesses for approval. Changing this setting leaves existing decisions in place. |

If deployment fails, check the environment settings and service logs without sharing secrets. Keep public signup paused during any rollback. The older server does not enforce suspensions or plan limits. A rollback to 0.2.2 requires the previous signup setting, and any new workspaces require careful review before reopening access.

## Accounts and access

- New owners select **Create owner account**, supply a business name, email and password and enter the 8-digit email code. It expires after 10 minutes or five incorrect guesses. Wait 60 seconds to resend. No shared owner code is required.
- Returning owners sign in normally. Older accounts can verify under **More → Verify email** before requesting Premium or creating another business. The admin challenge also verifies the administrator's address.
- Owners invite clients from the client record. Give the invitation privately to the intended recipient. New clients choose **I have an invitation** and verify the matching email. Existing users select **Switch workspace → Join with invitation**.
- Suspension blocks API access to that business for owners and clients. It leaves unrelated businesses alone. Already displayed data may remain visible until the next server request. The reason appears to the owner. Use **Restore access** to reopen. Admin history displays the latest 60 actions and requests.
- Owners use **More → Business subscription** to request or withdraw a request. Free covers 10 active clients per business. Paused clients do not count. Premium is ₦4,500 per month with unlimited active clients. Each manual grant adds a calendar month to the later of the current expiry or now. There is no automatic charge or renewal. After expiry or downgrade, existing client records are retained. Further additions and reactivations must fit the Free limit.
- Business service pricing under **Plans** is independent of the ServiceHub+ subscription. A plan request does not prove payment. In the default test environment Paystack accepts test keys only. The optional test webhook path is `/paystack/events`. In test mode the wallet is a simulated ledger and bank references are for test review only. Use sample data. No real transfers or payouts occur.

## Android pilot

Install ServiceHubPlus-v0.5.1.apk on Android 8 or later with a current WebView. This pilot uses the same signing certificate and application ID as the supplied v0.4.0 pilot, com.synthaxlab.servicehubplus.pilot. Version 0.2.2 uses a different ID and remains installed separately. The v0.5 app targets the existing HTTPS service. Sign in again after a restart. A full sign-out disables alerts on this device.

Build with Node 24, JDK 17 or 21, Gradle 8.10.2, Android SDK 35 and build tools 35.0.0. Set ANDROID_HOME and run `bash build-android.sh` in this folder. The test signing script uses a local test key. It generates one if needed. No private key is included. For public releases, use your own protected release key. An independently signed APK cannot update this pilot in place.

## Local testing without email or hosting costs

Use Node.js 24 in the extracted folder. Run these commands with the production environment variables unset.

```sh
npm ci --ignore-scripts
node setup-local.js
npm run build
npm test
npm start
```

Open [the local portal](http://127.0.0.1:4780). Register admin@example.test as an owner. Read the simulated emails in your terminal, including the separate admin code. This configuration uses SQLite on loopback. The setup script preserves an existing .env file. Opening the bundled HTML directly starts the offline sample, which has no online account controls.

The API tests use SQLite by default. Set TEST_DATABASE_URL only to a disposable PostgreSQL database with schema creation permission to run them there. Optional mobile browser tests use Playwright and Chromium via `node tests/browser.cjs`. Set CHROMIUM_PATH if necessary. The browser test uses a disposable database and simulated email. The first admin challenge returns HTTP 428 until you verify the session.

Before opening registration broadly, verify email sending limits, rate limiting behind the hosting proxy, backups and restoration, privacy and abuse controls. The packaged build was tested locally with simulated email delivery. Hosted email delivery and physical phone installation still need validation.

## Mobile screens

These screenshots use a fictional business and simulated accounts.

[Owner subscription](docs/subscription.png) · [Admin dashboard](docs/dashboard.png) · [Business controls](docs/business.png)
