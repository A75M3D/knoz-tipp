import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

let updatePrompted = false;
const announceUpdate = () => { if (updatePrompted) return; updatePrompted = true; window.dispatchEvent(new Event('knooz:pwa-update')); };
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { announceUpdate(); },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    if (registration.waiting) announceUpdate();
    window.setInterval(async () => {
      try {
        await registration.update();
        if (registration.waiting) announceUpdate();
      } catch { /* الشبكة غير متاحة؛ سيعاد الفحص لاحقاً */ }
    }, 30_000);
  },
});
(window as any).__knoozUpdateSW = updateSW;

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
