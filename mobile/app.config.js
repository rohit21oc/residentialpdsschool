const fs = require('fs');
const path = require('path');

/**
 * Wraps app.json. Android push notifications need the Firebase file google-services.json in the build.
 * It is picked up from, in order: the GOOGLE_SERVICES_JSON file variable (EAS), or ./google-services.json
 * next to this file. Without either, the app still builds and runs; only phone push is unavailable.
 */
module.exports = ({ config }) => {
  const fromEnv = process.env.GOOGLE_SERVICES_JSON;
  const local = path.join(__dirname, 'google-services.json');
  const file = fromEnv && fs.existsSync(fromEnv) ? fromEnv : fs.existsSync(local) ? './google-services.json' : undefined;
  if (!file) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
};
