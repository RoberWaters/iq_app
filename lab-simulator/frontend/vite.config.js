import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      // El cliente de auth (src/api/auth.js) usa rutas relativas /auth/*
      // (el router del backend monta auth en /auth, no bajo /api). En produccion
      // nginx ya proxea /auth; en dev hay que proxearlo aqui tambien.
      '/auth': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
