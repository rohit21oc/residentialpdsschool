/**
 * Lets a release build sign itself from android/keystore.properties (never committed), so that
 * `./gradlew bundleRelease` produces a Play-ready, upload-key-signed .aab. Without that file the
 * release build falls back to the debug key, so a build never fails just because the key is missing
 * (such a file is NOT accepted by Play Console).
 *
 * keystore.properties (inside mobile/android/):
 *   storeFile=../keys/upload-keystore.jks     # path relative to mobile/android/app
 *   storePassword=...
 *   keyAlias=upload
 *   keyPassword=...
 * The same four values may instead come from the environment: PDS_KEYSTORE_FILE, PDS_KEYSTORE_PASSWORD,
 * PDS_KEY_ALIAS, PDS_KEY_PASSWORD.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// pds-release-signing';

const LOADER = `${MARK}
def pdsKeystoreProps = new Properties()
def pdsKeystoreFile = rootProject.file('keystore.properties')
if (pdsKeystoreFile.exists()) {
    pdsKeystoreFile.withInputStream { pdsKeystoreProps.load(it) }
}
def pdsSigning = { String prop, String env -> pdsKeystoreProps.getProperty(prop) ?: System.getenv(env) }
`;

const RELEASE_CONFIG = `        ${MARK}
        release {
            def storePath = pdsSigning('storeFile', 'PDS_KEYSTORE_FILE')
            if (storePath) {
                storeFile file(storePath)
                storePassword pdsSigning('storePassword', 'PDS_KEYSTORE_PASSWORD')
                keyAlias pdsSigning('keyAlias', 'PDS_KEY_ALIAS')
                keyPassword pdsSigning('keyPassword', 'PDS_KEY_PASSWORD')
            }
        }
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes(MARK)) return cfg;
    // 1. read the properties before the android { } block
    src = src.replace(/\nandroid \{/, `\n${LOADER}\nandroid {`);
    // 2. add a "release" signing config next to "debug"
    src = src.replace(/(signingConfigs \{\n)/, `$1${RELEASE_CONFIG}`);
    // 3. use it for the release build type when a key is configured
    src = src.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig pdsSigning('storeFile', 'PDS_KEYSTORE_FILE') ? signingConfigs.release : signingConfigs.debug`
    );
    cfg.modResults.contents = src;
    return cfg;
  });
};
