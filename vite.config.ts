import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { devApi } from './server/devApi.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), devApi()],
  ssr: {
    // Loaded natively by Node in the dev API so its WASM/assets resolve normally.
    external: ['@electric-sql/pglite', 'pg', 'undici', 'node-html-parser'],
  },
})
