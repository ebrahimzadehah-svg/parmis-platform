/* Fonts are bundled from npm (self-hosted): no third-party CDN (PHASE2_PLAN acceptance criteria). */
import '@fontsource-variable/vazirmatn';
import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
