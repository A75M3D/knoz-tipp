import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/knoz-tip/' : '/',
  plugins: [react(), VitePWA({ registerType: 'autoUpdate', includeAssets: ['icons/file_00000000b41c82109de7acb1d59ebf31.png'], workbox: { cleanupOutdatedCaches: true, skipWaiting: true, clientsClaim: true, navigateFallback: 'index.html', navigateFallbackDenylist: [/^\/api\//] }, manifest: { id: process.env.GITHUB_ACTIONS ? '/knoz-tip/?knoz-tip' : '/?knoz-tip', name: 'كنوز طب – Knooz Tibb', short_name: 'كنوز طب', description: 'منصة تعليمية ذكية لطلاب الطب البشري', lang: 'ar', dir: 'rtl', start_url: process.env.GITHUB_ACTIONS ? '/knoz-tip/?source=pwa' : '/?source=pwa', scope: process.env.GITHUB_ACTIONS ? '/knoz-tip/' : '/', display: 'standalone', orientation: 'portrait', theme_color: '#087f8c', background_color: '#f7fbfb', categories: ['education', 'medical'], icons: [{ src: 'icons/file_00000000b41c82109de7acb1d59ebf31.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: 'icons/file_00000000b41c82109de7acb1d59ebf31.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] } })],
});
