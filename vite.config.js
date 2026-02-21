import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/n8n-api': {
        target: process.env.VITE_N8N_PROXY_TARGET || 'https://n8n.example.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/n8n-api/, ''),
      },
    },
  },
})
