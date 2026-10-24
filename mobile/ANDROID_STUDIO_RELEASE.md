# Android Studio release guide (Play Console)

The native `android/` folder is generated from `app.json` and is not committed. Regenerate it whenever `app.json`, plugins or native dependencies change.

## 1. One-time setup on your PC
- Android Studio (latest stable) with Android SDK 36 and a JDK 17 (bundled with Studio).
- Set `ANDROID_HOME` to the SDK folder.
- `cd mobile && npm install`

## 2. Generate the Android project
```
cd mobile
npm run android:prebuild         # or android:prebuild:clean to rebuild from scratch
```
Open `mobile/android` in Android Studio and let Gradle sync finish.

## 3. Create the upload key (once, keep it safe)
```
keytool -genkeypair -v -storetype PKCS12 -keystore pds-upload.keystore \
  -alias pds-upload -keyalg RSA -keysize 2048 -validity 10000
```
Back the keystore and passwords up outside the repo. Losing them blocks future updates (Play App Signing lets Google reset an upload key, but avoid needing that). Never commit the file; `.gitignore` already blocks `*.keystore`, `*.jks` and `keystore.properties`.

Create `mobile/android/keystore.properties`:
```
storeFile=../../pds-upload.keystore
storePassword=YOUR_STORE_PASSWORD
keyAlias=pds-upload
keyPassword=YOUR_KEY_PASSWORD
```
`storeFile` is relative to `mobile/android/app`. Alternatively set the environment variables `PDS_KEYSTORE_FILE`, `PDS_KEYSTORE_PASSWORD`, `PDS_KEY_ALIAS`, `PDS_KEY_PASSWORD`. Without either, the release build falls back to the debug key, which Play will reject.

## 4. Build the bundle (AAB)
- Android Studio: Build > Generate Signed App Bundle / APK > Android App Bundle, or
- Terminal: `cd mobile/android && ./gradlew bundleRelease`

Output: `mobile/android/app/build/outputs/bundle/release/app-release.aab`

## 5. Every release
- Increase `android.versionCode` in `app.json` (must be higher than the last upload) and update `version`.
- Run `npm run android:prebuild`, then build again.

## 6. Play Console checklist
- **App access**: provide test logins (staff, parent, student) for the reviewer.
- **Privacy policy URL**: `https://<your-domain>/privacy-policy`
- **Data safety**: collects name, email, phone, address, photos (student photo), user IDs, payment info handled by Razorpay (not stored by the app), app activity, device ID for push token. Data is encrypted in transit; users can request deletion (see Privacy Policy section 9). No data sold, no ads. Data is shared with service providers only.
- **Permissions**: CAMERA (scan ID cards for attendance) and POST_NOTIFICATIONS (alerts). Storage, overlay and microphone permissions are blocked.
- **Account deletion**: provide the web URL or contact for deletion requests (the Privacy Policy describes the process).
- **Content rating and target audience**: school app used by parents and staff; declare children are covered by a parent-managed account, no ads.
- **Target API**: Expo SDK 54 targets API 36, which satisfies the current Play requirement.
- **Push notifications**: keep `google-services.json` in `mobile/` so FCM works in the release build.
- Use an internal testing track first, then promote to production.

## Expo Go note
Remote push notifications do not work in Expo Go on Android. For local testing use a development build: `cd mobile && npx expo run:android`.
