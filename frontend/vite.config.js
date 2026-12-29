import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.BACKEND_URL ?? 'http://localhost:5000';

export default defineConfig({
  plugins: [react()],
  server: {
    // One rule covers the API, the webhooks and the socket, as it does on Vercel.
    proxy: { '/api': { target: backend, ws: true } },
  },
});
