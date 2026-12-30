import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Ignore Vite HMR WebSocket connection errors per AI Studio environment constraints
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      (reason && (reason.message || reason.stack || String(reason))) || '';
    if (
      msg.includes('WebSocket') ||
      msg.includes('ws://') ||
      msg.includes('wss://') ||
      msg.includes('@vite/client') ||
      msg.includes('closed without opened')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation?.();
    }
  });
}

// Register lightweight Firestore-safe PWA Service Worker in production only;
// in Vite dev mode, unregister stale workers so dev dependency hashes never mismatch.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch(() => {
          // Silently ignore in restricted preview iframes or unsupported contexts
        });
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          reg.unregister().catch(() => {});
        });
      })
      .catch(() => {});
  }
}

if (typeof window !== 'undefined' && import.meta.env.DEV) {
  window.addEventListener('error', (event) => {
    const msg = String(event?.message || event?.error?.message || '');
    if (
      msg.includes('resolveDispatcher') ||
      msg.includes('Invalid hook call')
    ) {
      const key = '__pullman_dev_react_cache_recover';
      const last = Number(sessionStorage.getItem(key) || '0');
      if (Date.now() - last > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
