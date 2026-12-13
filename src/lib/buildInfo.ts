export const BUILD_INFO = {
  version: import.meta.env.VITE_APP_VERSION || '1.0.0',
  commit: import.meta.env.VITE_GIT_SHA || 'unknown',
  builtAt: import.meta.env.VITE_BUILD_TIMESTAMP || 'unknown',
  deployment: import.meta.env.VERCEL_ENV || (import.meta.env.MODE === 'production' ? 'production' : import.meta.env.MODE),
};
