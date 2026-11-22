import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD) {
  // Register offline Service Worker in production builds
  registerSW({
    immediate: true,
    onOfflineReady() {
      console.info('JAIN ATTENDANCE & PAYROLL is ready for offline use.');
    },
  });
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  // Clear any previously registered dev service worker that could stall preview reloads
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        void reg.unregister();
      });
    })
    .catch(() => {
      // Ignore SW cleanup errors in restricted iframes
    });
}

createRoot(document.getElementById('root')!).render(<App />);
