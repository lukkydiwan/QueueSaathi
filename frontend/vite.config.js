import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.BACKEND_URL ?? 'http://localhost:5000';

// Social previews need a full image address. Vercel provides the production domain at build time.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const siteUrl = {
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', domain ? `https://${domain}` : ''),
};

export default defineConfig({
  plugins: [react(), siteUrl],
  server: {
    // One rule covers the API, the webhooks and the socket, as it does on Vercel.
    proxy: { '/api': { target: backend, ws: true } },
  },
});
