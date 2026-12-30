# ServiceHub+ 0.5.1 · Invoice payments

This release candidate defaults to test payments. Installing the APK does not change the server. Never send a Paystack secret in chat, place it in Android assets, or commit it to Git. The APK uses the pilot certificate. Use your own protected signing key for a public production release and plan how existing users will install it.

## Scope and decisions to confirm

- The live flow covers client invoices in NGN. Only the invited, verified client linked to the invoice can start checkout. Each business needs its own operator-approved Paystack subaccount.
- The business pays Paystack fees plus a SynthaxLab commission of 1% on Free or 0% on Premium. The server uses the plan at the first checkout for each reference, calculates the commission on the full invoice including tax and rounds to the nearest kobo, with half a kobo rounded up. The client pays the invoice amount. For a ₦100,000 invoice, the Free commission is ₦1,000 and the Premium commission is ₦0. Confirm this arrangement with Paystack and participating businesses before enabling it.
- The live ledger records verified receipts. Paystack handles payouts. Direct bank reference approval and withdrawal requests are disabled in live mode. Premium remains a separate manual request at ₦4,500 per month.
- Refunds, reversals, disputed payments, failed settlements and late payments need manual reconciliation. Check the Paystack dashboard and bank records before acting on a discrepancy. The receipt total does not reflect later adjustments. Do not advertise it as available cash.
- Keep the current site and pilot app available until a real device, approved business and verified payment flow have passed acceptance checks.

## Prepare the server

1. Back up the pilot database and keep its URL private. Record the current deployment commit. In test mode, deploy the extracted project at the root of the repository connected to Render. Keep Node 24, the original mail, admin and Firebase settings and the existing build and start commands. Run the regression tests against disposable databases. Keep all test customers and balances in the pilot database.
2. Confirm activation and eligibility for subaccounts in the [Paystack dashboard](https://dashboard.paystack.com/). Verify the bank account and owner of the first participating business, then create its live subaccount with a zero default platform percentage. The server overrides this per checkout using transaction_charge in kobo. Record the unique ACCT code privately. Confirm that Paystack reports the subaccount as verified and active.
3. Prepare a separate, empty production PostgreSQL database. This is a clean start. Existing pilot logins, businesses and records stay in the test database. There is no automatic migration. If those users need their existing records, plan a reviewed migration before changing the public service. Never edit the payment_environment table to bypass the mode check.
4. Schedule the cutover. Keep the original Render hostname if using this APK with Android notifications. Open the service's Environment settings. Apply the production settings below together, with checkout paused. Keep all required mail and admin settings from the README. Use one deployment for the database and mode changes. Starting in test mode on the new database would pin it to test.

| Setting | Initial live staging value |
| --- | --- |
| NODE_ENV | production |
| DATABASE_URL | The new PostgreSQL connection string |
| PAYMENT_MODE | live |
| PAYSTACK_LIVE_KEY | The live secret entered directly into Render |
| PAYSTACK_DESTINATIONS | {} |
| LIVE_CHECKOUT_ENABLED | false |
| LOCAL_MAIL | Remove this setting |
| PAYSTACK_TEST_KEY | Remove it from the production service |

5. Open the updated web portal, confirm v0.5.1 and register the first business with a verified email. Under More → SynthaxLab admin, verify the admin session and open that business. Match its Business ID and owner against the approved beneficiary. Use the actual ID and subaccount code in the server-only PAYSTACK_DESTINATIONS setting. Each pair must be unique. The following is an illustrative placeholder.

```json
{"10101010-1010-4010-8010-101010101010":"ACCT_example"}
```

6. In Paystack live settings, add the HTTPS webhook for charge.success. Keep any other applications' webhook endpoints intact. When using the current Render address, use https://servicehub-plus-free.onrender.com/paystack/events . If using another server, substitute its actual HTTPS origin. The download site does not receive webhooks.
7. Confirm that the new client shows Live, an unconfigured business cannot start payments and older APKs are prompted to update. Confirm email verification, notifications and database backups. Configure monitoring for incomplete payments and webhook failures. Rehearse the mapping with a controlled business before allowing other businesses. The UI test uses simulated responses and cannot establish which fields Paystack returns for your particular account.

## Controlled launch and pause

Only after agreeing on the fee policy and verifying the first destination, set LIVE_CHECKOUT_ENABLED to true and deploy. This permits real payments for every mapped business. Start with one. Use a genuine, authorized low-value invoice and a consenting client. Confirm the merchant and amount on the Paystack page. Compare the charge reference, NGN amount, payer, subaccount, fee and settlement with the Paystack dashboard. Check that only one receipt and one service renewal appear after repeated verification. Check actual bank settlement before expansion.

If debited without a receipt, never pay again to force a refresh. Use Payments → Check payment status, then compare by reference. Missing or unexpected beneficiary fields block automatic credit. A server timeout after checkout initialization may require reconciliation. Keep the reference and contact Paystack when necessary.

Set LIVE_CHECKOUT_ENABLED to false to stop issuing checkout links while keeping live webhooks and status checks working. Already issued URLs may still accept payment. Resolve outstanding checkouts before any rollback. Avoid pointing an older build at live data. Never switch the live database back to test.

## References

- [Paystack business activation](https://support.paystack.com/en/articles/2125506)
- [Split payments and fee bearer](https://paystack.com/docs/payments/split-payments/)
- [Subaccount API](https://paystack.com/docs/api/subaccount/)
- [Payment verification](https://paystack.com/docs/payments/verify-payments/)
- [Webhook setup](https://paystack.com/docs/payments/webhooks/)
