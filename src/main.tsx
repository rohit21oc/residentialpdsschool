import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { CookieConsent } from './components/common/CookieConsent';
import { applySchoolFavicon } from './utils/favicon';
import { installApiFetchTimeout } from './services/fetchTimeout';

// A hung API request must end in an error state instead of an endless loading screen
installApiFetchTimeout();

// Immediately synchronize browser tab favicon with school logo
applySchoolFavicon();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <CookieConsent />
  </StrictMode>,
);
