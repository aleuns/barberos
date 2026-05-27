import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  envDir: path.resolve(__dirname, '../../'),
  envPrefix: ['VITE_', 'PLAN_'],
  plugins: [react()],
  resolve: {
    alias: {
      '@barberos/shared': command === 'build'
        ? path.resolve(__dirname, '../../packages/shared/dist/index.js')
        : path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5174,
    strictPort: true,
  },
}));
