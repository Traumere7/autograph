import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 显式绑定 IPv4 回环，避免 Windows 上 localhost 解析到 ::1 导致 fetch 连接被拒
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      // 开发环境将 /api 代理到 FastAPI 后端
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
