/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Installable + offline (Workbox). Registered from React (UpdateBar) so updates wait for the user's OK.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Chess Trainer',
        short_name: 'Chess Trainer',
        description: 'Personal chess trainer: game review, opening courses, puzzles and training from your own mistakes.',
        theme_color: '#0e1116',
        background_color: '#0e1116',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // app shell, pieces, sounds, opening courses and the Stockfish engine (wasm ≈ 1.85 MB) work offline
        globPatterns: ['**/*.{js,css,html,svg,png,mp3,wasm,json,webmanifest}'],
        globIgnores: ['data/puzzles/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        // puzzle bands (≈ 300 KB each) are cached the first time they're used; chess.com / Lichess APIs are never cached
        runtimeCaching: [
          {
            urlPattern: /\/data\/puzzles\/b\d+\.json$/,
            handler: 'CacheFirst',
            options: { cacheName: 'puzzle-bands', expiration: { maxEntries: 20 } },
          },
          { urlPattern: /\/data\/puzzles\/index\.json$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'puzzle-index' } },
        ],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
})
