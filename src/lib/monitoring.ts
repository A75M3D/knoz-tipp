import * as Sentry from '@sentry/react';

const dsn = String(import.meta.env.VITE_SENTRY_DSN || '').trim();
const enabled = Boolean(dsn);

// KNOOZ_ERROR_LOGGING: لا نرسل أي حدث إذا لم يضف المشرف VITE_SENTRY_DSN.
// الـ DSN عمداً متغير عام للمتصفح؛ لا تضع هنا مفاتيح Firebase الخاصة أو ImageKit private key.
if (enabled) {
  Sentry.init({
    dsn,
    enabled: true,
    environment: import.meta.env.MODE || 'production',
    release: import.meta.env.VITE_APP_VERSION || undefined,
    tracesSampleRate: 0.1,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.headers;
      }
      return event;
    },
  });
}

export function reportError(error: unknown, context?: Record<string, unknown>) {
  if (!enabled) {
    console.error('[KNOOZ_ERROR_LOGGING_DISABLED]', error, context || '');
    return;
  }
  Sentry.withScope(scope => {
    if (context) Object.entries(context).forEach(([key, value]) => scope.setExtra(key, value));
    Sentry.captureException(error);
  });
}

export function reportMessage(message: string, context?: Record<string, unknown>) {
  if (!enabled) { console.warn('[KNOOZ_MONITORING]', message, context || ''); return; }
  Sentry.withScope(scope => {
    if (context) Object.entries(context).forEach(([key, value]) => scope.setExtra(key, value));
    Sentry.captureMessage(message, 'info');
  });
}

export function setMonitoringUser(user: { uid: string; isAdmin?: boolean } | null) {
  if (!enabled) return;
  Sentry.setUser(user ? { id: user.uid, segment: user.isAdmin ? 'admin' : 'student' } : null);
}

export function isMonitoringEnabled() { return enabled; }
