import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const isPages = Boolean(process.env.GITHUB_ACTIONS);
const pagesBase = '/knoz-tipp/';
const buildInfo = {
  version: process.env.npm_package_version || '1.0.0',
  commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || process.env.VITE_GIT_SHA || 'unknown',
  builtAt: process.env.VITE_BUILD_TIMESTAMP || new Date().toISOString(),
  deployment: process.env.VERCEL_ENV || (isPages ? 'github-pages' : 'production'),
};

export default defineConfig({
  base: isPages ? pagesBase : '/',
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(buildInfo.version),
    'import.meta.env.VITE_GIT_SHA': JSON.stringify(buildInfo.commit),
    'import.meta.env.VITE_BUILD_TIMESTAMP': JSON.stringify(buildInfo.builtAt),
    'import.meta.env.VERCEL_ENV': JSON.stringify(buildInfo.deployment),
  },
  plugins: [react(), VitePWA({ registerType: 'prompt', includeAssets: ['icons/file_00000000b41c82109de7acb1d59ebf31.png'], workbox: { cleanupOutdatedCaches: true, skipWaiting: false, clientsClaim: true, navigateFallback: 'index.html', navigateFallbackDenylist: [/^\/api\//] }, manifest: { id: isPages ? `${pagesBase}?knoz-tip` : '/?knoz-tip', name: 'كنوز طب – Knooz Tibb', short_name: 'كنوز طب', description: 'منصة تعليمية ذكية لطلاب الطب البشري', lang: 'ar', dir: 'rtl', start_url: isPages ? `${pagesBase}?source=pwa` : '/?source=pwa', scope: isPages ? pagesBase : '/', display: 'standalone', orientation: 'portrait', theme_color: '#087f8c', background_color: '#f7fbfb', categories: ['education', 'medical'], icons: [{ src: 'icons/file_00000000b41c82109de7acb1d59ebf31.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: 'icons/file_00000000b41c82109de7acb1d59ebf31.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] } })],
});
