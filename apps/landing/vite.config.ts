import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  envDir: path.resolve(__dirname, '../../'),
  envPrefix: ['VITE_', 'PLAN_'],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        salon: path.resolve(__dirname, 'turnosalon.html'),
        consulta: path.resolve(__dirname, 'turnoconsulta.html'),
      },
    },
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@barberos/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5175,
    strictPort: true,
  },
});