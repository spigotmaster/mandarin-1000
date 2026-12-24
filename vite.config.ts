import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const base = '/mandarin-1000/'; // must match the repo name, or GitHub Pages shows a blank page

export default defineConfig({
  base,
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // never reload in the middle of a session
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'Thousand',
        short_name: 'Thousand',
        description: 'Travel Mandarin and Italian for people who already know some',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#e6f1f7',
        theme_color: '#e6f1f7',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        cacheId: 'mandarin-1000', // other apps on the same github.io address keep their own caches
        globPatterns: ['**/*.{js,css,html,json,woff2,png,svg}'],
        globIgnores: ['drive/**'], // Drive mode's recordings are big, so they are only saved when asked for
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
