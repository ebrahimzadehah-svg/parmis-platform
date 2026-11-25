/* Fonts are bundled from npm (self-hosted): no third-party CDN (PHASE2_PLAN acceptance criteria). */
import '@fontsource-variable/vazirmatn';
import '@fontsource-variable/estedad';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource-variable/readex-pro';
import '@fontsource-variable/alexandria';
import '@fontsource-variable/inter';
import '@fontsource-variable/geist';
import '@mantine/core/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
