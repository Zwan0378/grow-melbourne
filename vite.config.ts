import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // MapLibre starts its worker as an ES module, so workers must be bundled as ES too.
  // MapLibre 以 ES module 方式启动 worker，所以 worker 也必须按 ES 格式打包。
  worker: {
    format: 'es',
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
