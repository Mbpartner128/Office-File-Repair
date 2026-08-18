import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const alias = {
  '@core': resolve('src/core'),
  '@engines': resolve('src/engines'),
  '@validation': resolve('src/validation'),
  '@licensing': resolve('src/licensing'),
  '@shared': resolve('src/shared'),
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias },
    build: {
      rollupOptions: {
        // The repair worker runs in a separate utilityProcess. electron-vite has
        // no dedicated "worker" target, so it is built as an extra input of the
        // main pipeline and emitted as out/main/repair-worker.js.
        input: {
          index: resolve('src/main/index.ts'),
          'repair-worker': resolve('src/worker/repair-worker.ts'),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/preload/index.ts'),
        },
      },
    },
  },
  renderer: {
    root: 'src/renderer',
    // Bind the dev server to IPv4 so Electron (which resolves "localhost" to ::1
    // first on Windows) can reach it — otherwise the main process gets
    // ERR_CONNECTION_REFUSED loading the renderer URL.
    server: {
      host: '127.0.0.1',
      port: 5173,
    },
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer'),
        '@shared': resolve('src/shared'),
      },
    },
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
        },
      },
    },
  },
})
