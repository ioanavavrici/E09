import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import glasSession from './glas-session.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), basicSsl(), glasSession({ env })],
    server: {
      host: true,
      port: 5173,
      proxy: {
        '/api/museum': 'http://127.0.0.1:8787',
        '/api/rover': 'http://127.0.0.1:8787',
      },
    },
    preview: {
      host: true,
      port: 4173,
    },
  }
})
