import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

// Offline support; skipped when embedded (e.g. a preview frame), where service workers are unavailable.
if ('serviceWorker' in navigator && window.self === window.top) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      // An installed web app is rarely reloaded, so look for a new version when it comes back to the front and now and then.
      if (!reg) return;
      const check = () => void reg.update().catch(() => undefined);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
      setInterval(check, 30 * 60_000);
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
