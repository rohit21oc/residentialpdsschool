import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { CookieConsent } from './components/common/CookieConsent';
import { applySchoolFavicon } from './utils/favicon';
import { installApiFetchTimeout } from './services/fetchTimeout';
import { installApiGetDedupe } from './services/fetchDedupe';
import { parseCurrentRoute } from './services/routerService';
import { preloadForRoute } from './utils/viewChunks';

// A hung API request must end in an error state instead of an endless loading screen
installApiFetchTimeout();
// Concurrent identical GETs (two screens asking for the same list at once) share one network request
installApiGetDedupe();

// Begin downloading the page this URL needs now, in parallel with the rest of start-up (not after React decides).
try { preloadForRoute(parseCurrentRoute()); } catch { /* the page's own lazy load still works */ }

// Immediately synchronize browser tab favicon with school logo
applySchoolFavicon();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <CookieConsent />
  </StrictMode>,
);
