import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.BACKEND_URL ?? 'http://localhost:5000';

// Social previews need a full image address. Render and Vercel provide it at build time.
const { RENDER_EXTERNAL_URL, VERCEL_PROJECT_PRODUCTION_URL: vercelDomain } = process.env;
const address = RENDER_EXTERNAL_URL ?? (vercelDomain ? `https://${vercelDomain}` : '');
const siteUrl = {
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', address),
};

export default defineConfig({
  plugins: [react(), siteUrl],
  server: {
    // One rule covers the API, the webhooks and the socket, as it does in production.
    proxy: { '/api': { target: backend, ws: true } },
  },
});
