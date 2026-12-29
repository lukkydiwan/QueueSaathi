import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { notFound } from './middleware/errors.js';

export const SITE_DIR = fileURLToPath(new URL('../../frontend/dist', import.meta.url));

/** Serves the built frontend, or returns null when there is no build (local development). */
export function site(dir) {
  if (!dir || !existsSync(path.join(dir, 'index.html'))) return null;
  const router = express.Router();
  // Vite puts a content hash in these names, so a changed file always gets a new address.
  router.use('/assets', express.static(path.join(dir, 'assets'), { immutable: true, maxAge: '1y' }), notFound);
  router.use(express.static(dir, { index: false }));
  // Any other address is a page of the single-page app, which has its own "not found" page.
  router.get(/^\/(?!api(\/|$))/, (req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: dir });
  });
  return router;
}
