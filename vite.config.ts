import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Relative paths, so the build works under any folder.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  // The long simulations are slow on a busy computer.
  test: { testTimeout: 30_000 },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
