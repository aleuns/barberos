import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  envDir: path.resolve(__dirname, '../../'),
  envPrefix: ['VITE_', 'PLAN_'],
  plugins: [react()],
  resolve: {
    alias: {
      '@barberos/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'https://api.turnogestor.com',
        changeOrigin: true,
        secure: true,
      },
    },
  },
});
