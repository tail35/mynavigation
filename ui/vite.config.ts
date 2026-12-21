import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 开发期代理目标；本机 8080 被 SRS 占用，后端开发端口为 18080。
const API_TARGET = 'http://127.0.0.1:18080';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: API_TARGET,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
