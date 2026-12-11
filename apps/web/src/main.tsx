import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans-devanagari/400.css';
import '@fontsource/ibm-plex-sans-devanagari/500.css';
import '@fontsource/ibm-plex-sans-devanagari/600.css';
import '@fontsource/noto-sans-bengali/400.css';
import '@fontsource/noto-sans-bengali/500.css';
import '@fontsource/noto-sans-bengali/600.css';
import '@fontsource/noto-sans-oriya/400.css';
import '@fontsource/noto-sans-oriya/500.css';
import '@fontsource/noto-sans-oriya/600.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import './i18n';
import './styles/index.css';
import App from './App';
import { migrateLegacyLocalData } from './lib/dbMigration';
import { installGlobalErrorHandlers } from './lib/globalErrors';
import { initPwaInstall } from './lib/pwaInstall';

installGlobalErrorHandlers();

// Must run before React mounts: the browser fires `beforeinstallprompt` early and only
// once, so a listener added later would miss it and the install button would never appear.
initPwaInstall();

void migrateLegacyLocalData().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
