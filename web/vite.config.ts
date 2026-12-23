import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const localCore = fileURLToPath(new URL('../src/core', import.meta.url))
const monorepoCore = fileURLToPath(new URL('../../houduan/dsh-yinkai-decision/src/core', import.meta.url))
const core = existsSync(localCore) ? localCore : monorepoCore

export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: { alias: { '@yinkai/core': core } },
  server: {
    host: '127.0.0.1',
    fs: { allow: [root, core] },
    proxy: { '/api': { target: 'http://127.0.0.1:3790', changeOrigin: true } },
  },
})
