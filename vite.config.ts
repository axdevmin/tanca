import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error script sans types
import { version } from './scripts/version.mjs';

export default defineConfig({
  root: 'src/client',
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(version()) },
  build: { outDir: '../../dist/client', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  server: {
    port: 5173,
    proxy: {
      // Barre finale voulue : sans elle, le fichier /api.ts partirait aussi au serveur.
      '/api/': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
});
