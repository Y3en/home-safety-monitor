import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// ตอนพัฒนา: หน้าเว็บอยู่ที่ :5173 และ proxy /api ไป backend
// หน้าเว็บเรียก API ด้วย relative URL เสมอ จึงไม่มี URL/secret ใดฝังใน bundle
// (ตัวแปร API_PROXY_TARGET ใช้เฉพาะตอน dev server ไม่ถูกส่งเข้า bundle)
const target = process.env.API_PROXY_TARGET ?? `http://localhost:${process.env.PORT ?? 3000}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target, changeOrigin: false } },
  },
  build: { outDir: 'dist', sourcemap: false },
});
