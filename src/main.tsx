import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { reportError } from './lib/monitoring';

// ملاحظة ثابتة: أي نسخة جديدة أو تغيير في قيم SW يجب أن يظهر فوراً للمستخدم.
// لا نعتمد على إعادة فتح التطبيق: نطلب update()، نفعّل العامل المنتظر، نمسح كل
// كاشات Workbox الخاصة بالتطبيق، ثم تعيد الواجهة التحميل بعنوان غير مخزّن
// (انظر refreshApp في App.tsx) مع إبقاء localStorage وIndexedDB كما هما.
let updatePrompted = false;
let currentRegistration: ServiceWorkerRegistration | undefined;
const announceUpdate = () => {
  if (updatePrompted) return;
  updatePrompted = true;
  (window as any).__knoozUpdateAvailable = true;
  window.setTimeout(() => window.dispatchEvent(new Event('knooz:pwa-update')), 0);
};
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { announceUpdate(); },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    currentRegistration = registration;
    const checkForUpdate = async () => {
      try { await registration.update(); if (registration.waiting) announceUpdate(); } catch { /* الشبكة غير متاحة؛ سيعاد الفحص لاحقاً */ }
    };
    if (registration.waiting) announceUpdate();
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) announceUpdate();
      });
    });
    void checkForUpdate();
    window.setInterval(checkForUpdate, 30_000);
    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkForUpdate(); });
  },
});
(window as any).__knoozUpdateSW = updateSW;
(window as any).__knoozPwaRegistration = () => currentRegistration;

class AppErrorBoundary extends React.Component<React.PropsWithChildren, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error, info: React.ErrorInfo) { console.error('Knooz Tibb UI error:', error); reportError(error, { boundary: 'root', componentStack: info.componentStack || 'unknown' }); }
  recover = async () => {
    try {
      const registrations = await navigator.serviceWorker?.getRegistrations?.() || [];
      await Promise.all(registrations.map(registration => registration.unregister()));
      const keys = await window.caches?.keys?.() || [];
      await Promise.all(keys.map(key => window.caches.delete(key)));
    } finally { window.location.reload(); }
  };
  render() {
    if (!this.state.hasError) return this.props.children;
    return <div dir="rtl" className="grid min-h-screen place-items-center bg-[#f7fbfb] p-6 text-center text-[#173f4a]"><div className="w-full max-w-md rounded-[32px] border border-[#dcefee] bg-white p-8 shadow-[0_20px_60px_rgba(8,127,140,.15)]"><img src={`${import.meta.env.BASE_URL}icons/file_00000000b41c82109de7acb1d59ebf31.png`} alt="شعار كنوز طب" className="mx-auto h-24 w-24 rounded-3xl object-contain"/><h1 className="mt-6 font-display text-2xl">حدثت مشكلة مؤقتة</h1><p className="mt-3 text-sm leading-7 text-slate-500">نظّفنا طريقة الاستعادة. اضغط الزر لإعادة تحميل آخر نسخة من المنصة.</p><button onClick={this.recover} className="mt-6 rounded-xl bg-teal px-6 py-3 text-sm font-bold text-white">إعادة تحميل المنصة</button></div></div>;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><AppErrorBoundary><App /></AppErrorBoundary></React.StrictMode>);
