/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { createPwaManifest } from './src/pwaConfig';

export default defineConfig(({ mode }) => {
  const base = mode === 'production' ? '/cadcat/' : '/';

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'favicon.ico',
          'icons/cadcat-icon-dark.svg',
          'icons/cadcat-icon-light.svg',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/icon-512-maskable.png',
          'icons/apple-touch-icon.png',
          'icons/favicon.ico',
          'icons/favicon-32.png',
          'icons/favicon-64.png',
          'icons/icon-light-192.png',
          'icons/icon-light-512.png',
        ],
        manifest: createPwaManifest(base),
        workbox: {
          cacheId: 'cadcat',
          globPatterns: ['**/*.{js,css,html,svg,json,png,ico}'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    test: {
      globals: true,
      environment: 'jsdom',
      include: ['tests/**/*.{test,spec}.{ts,tsx}'],
    },
    build: {
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-three': ['three'],
            'vendor-pdf': ['jspdf'],
            'vendor-zod': ['zod'],
          },
        },
      },
    },
  };
});
