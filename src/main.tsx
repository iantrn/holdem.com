import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/app.css';
import './ui/styles/table.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';

if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    // Sans service worker, l'application marche aussi : elle demande seulement le réseau au chargement.
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });

// Avant le premier affichage : évite un éclair clair sur un appareil en thème sombre.
document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches
  ? 'dark'
  : 'light';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
