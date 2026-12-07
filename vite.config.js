import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import glasSession from './glas-session.js'
// https://vite.dev/config/
export default defineConfig({
  plugins: [react(),glasSession()],
})
