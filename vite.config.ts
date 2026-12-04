import { defineConfig } from 'vite';
import { pwa } from './build/pwa-plugin';

// Base path: BASE_PATH env or `vite build --base=/play/paddle-duel/`. Defaults to "/".
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [pwa('paddle-duel')],
  server: { host: '127.0.0.1', port: 5631, strictPort: true },
  preview: { host: '127.0.0.1', port: 5632, strictPort: true },
});
