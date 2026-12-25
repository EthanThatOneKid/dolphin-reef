import { fileURLToPath } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// Relative paths, so the build works under any folder.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  plugins: [VitePWA({
    // src/install.ts registers it, and decides when a new version starts. The manifest is in public/.
    registerType: 'prompt', injectRegister: false, manifest: false,
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
      // Every world has its own address, but they are all the one page. Anything else, like og.jpg, is not.
      navigateFallbackAllowlist: [/^\/(\?|$)/],
    },
  })],
  // The long simulations are slow on a busy computer.
  test: { testTimeout: 30_000 },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
