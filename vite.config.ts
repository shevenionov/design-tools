import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { diskSave } from './server/disk-save.ts'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), diskSave()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
