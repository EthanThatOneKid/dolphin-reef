import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// Relative paths, so the build works under any folder.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
