# ServiceHub+ v0.4.0 • Firebase startup fix

## Apply to the existing project

Copy server/push.js over the same file in your v0.4.0 repository. If you have customized it, merge your edits. The test file is optional. Commit and deploy the change. The APK, database, Node version and dependencies stay the same.

If the new logs contain [FCM] Background checks only, the API can still serve requests and the warning identifies the configuration problem. A healthy web server alone does not prove successful push delivery.

## Set up with two files on Render

1. Open servicehub-plus-free → Environment → Secret Files. Add google-services.json with the full Android client configuration from Firebase. Use the Android app registered as com.synthaxlab.servicehubplus.pilot.
2. Add firebase-admin.json with the private service account JSON from the same project. Use a service account with Firebase Cloud Messaging send permission. Never commit these files or post the private key in chat.
3. Add the following two variables in Environment. Set each name and value separately without quotes.

| Name | Value |
| --- | --- |
| FCM_ANDROID_CONFIG_FILE | /etc/secrets/google-services.json |
| GOOGLE_APPLICATION_CREDENTIALS | /etc/secrets/firebase-admin.json |

4. Save and deploy. With this patch FCM_ANDROID_CONFIG_FILE takes precedence over all four manually entered FCM values. An unreadable file leaves background checks enabled. Keep your existing database and email variables unchanged.
5. Sign back into the Android app and open More → Android notifications. Enable alerts or save preferences. Look for **Push and background checks**. Use another account to send a support ticket while the recipient phone is on the home screen. The local test notification checks only Android.

## Alternative using the original environment settings

Leave FCM_ANDROID_CONFIG_FILE unset. Use the values from the matching Android client in google-services.json and the same private credential path as above.

| Variable | Source |
| --- | --- |
| FCM_PROJECT_ID | project_info.project_id |
| FCM_SENDER_ID | project_info.project_number, digits only |
| FCM_APP_ID | client_info.mobilesdk_app_id, including the full 1:NUMBER:android:... prefix |
| FCM_API_KEY | api_key[0].current_key |
| GOOGLE_APPLICATION_CREDENTIALS | /etc/secrets/firebase-admin.json |

The number in the app ID must equal the sender ID. For background checks alone, leave the four FCM values, FCM_ANDROID_CONFIG_FILE and GOOGLE_APPLICATION_CREDENTIALS unset. Never remove DATABASE_URL, SUPER_ADMIN_EMAIL, RESEND_API_KEY or EMAIL_FROM to troubleshoot Firebase.

## Local verification

Use Node.js 24 and run npm test in the project folder. The configuration tests use temporary generated test credentials and no live Firebase requests.
